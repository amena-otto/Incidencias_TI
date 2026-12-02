import { and, eq, inArray } from "drizzle-orm";
import { db } from "../db/client.js";
import {
  categories, imports as chatImports, incidentHistory, incidentMessages, incidentResponses, incidents,
  profiles, staffDirectory, teacherAliases, teacherPhones, teachers,
} from "../db/schema.js";
import { env } from "../config/env.js";
import { AppError, errors } from "../lib/http.js";
import { createPreview, consumePreview } from "../lib/preview-store.js";
import { extractLocation, normalize, sharedTokens, stableMessageFingerprint } from "../lib/text.js";
import { boundedText, limaDateTime, sanitizeFilename, sha256 } from "../lib/validation.js";
import { classify } from "../classifier/rules.js";
import { classifyV4 } from "../classifier/v4/adapter.js";
import { feedbackRepository } from "../classifier/v4/repository.js";
import { templateFeedbackRepository } from "../classifier/v4/templates.js";
import { CLASSIFIER_VERSION, type ContextOrigin } from "../classifier/v4/types.js";
import type { ScopeStatus } from "../classifier/ti-scope.js";
import { detectRole, isAnnouncement, isOutOfScopeSubject } from "../classifier/message-kind.js";
import { buildSenderCatalog, identifyMessages, tiStaffNameSet } from "../classifier/v4/senders.js";
import { classifyTiResponse } from "../classifier/v4/conversation.js";
import { parseConversation, type Msg } from "../importer/whatsapp.js";
import { matchTeacher } from "../teachers/matching.js";
import { normalizeWhatsAppPhone, phoneInputSchema } from "../teachers/phone.js";
import { requesterKindFromSenderRole } from "../incidents/requester.js";
import { getClassifierEngine, getContextWindowMinutes, getSenderCatalogConfig, getTiScopeConfig } from "./settings.js";
import type { Confidence, RequestType, RequesterKind } from "../db/schema.types.js";

export type PreviewCandidate = {
  candidateId: string;
  position: number;
  date: string;
  time: string;
  requesterName: string;
  /** Tipo de solicitante derivado del rol del clasificador; sólo trazabilidad. */
  requesterKind: RequesterKind;
  originalMessage: string;
  /** Fragmentos originales que formaron la solicitud agrupada (V4). */
  fragments?: Array<{ id: string; position: number; date: string; time: string; sender: string; text: string }>;
  categoryLabel: string;
  /** Etiqueta amigable para la tabla; la categoría canónica no se modifica. */
  displayCategoryLabel?: string;
  contextualization: string;
  /** Trazabilidad del texto (V4). V3 no informa origen. */
  contextOrigin?: ContextOrigin;
  contextTemplateId?: string | null;
  confidence: Confidence;
  explanation: string;
  matchedCategories: string[];
  ambiguous: boolean;
  suggestedStatus: string;
  responses: Array<{ id: string; position: number; sender: string; text: string; date: string; time: string; role: string; uncertain: boolean; score: number; isStaff: boolean; associationSource?: "automatic" | "manual" }>;
  teacherId: string | null;
  teacherSuggestion: ReturnType<typeof matchTeacher>["suggestion"];
  teacherCandidates: ReturnType<typeof matchTeacher>["suggestions"];
  teacherName: string | null;
  requestType: string;
  inclusionStatus: ScopeStatus;
  inclusionReason: string;
  tiTopics: string[];
  nonTiTopics: string[];
  mixed: boolean;
  possibleDuplicate: boolean;
  selected: boolean;
};

export type UnlinkedResponse = {
  id: string;
  position: number;
  date: string;
  time: string;
  sender: string;
  text: string;
  responseType: "SOLUCION_REAL" | "CONTEXTO_REAL" | null;
  suggestedCandidates: Array<{ candidateId: string; minutesAfterReport: number }>;
  reason: string;
};

export type ResponseDecision = {
  messageId: string;
  action: "link" | "unrelated";
  candidateId?: string;
};

export type PhoneAssociationDecision = { sender: string; teacherId: string };

export type ExcludedMessage = {
  position: number;
  date: string;
  time: string;
  sender: string;
  originalMessage: string;
  status: ScopeStatus | "duplicado";
  reason: string;
};

export type ImportPreview = {
  token: string;
  sourceName: string;
  channel: "whatsapp_txt" | "texto_pegado";
  totalMessages: number;
  contentHash: string;
  conversationKey?: string;
  candidates: PreviewCandidate[];
  excluded: ExcludedMessage[];
  unlinkedResponses: UnlinkedResponse[];
  excludedReasons: Array<{ status: string; reason: string; count: number }>;
  stats: {
    analyzed: number;
    detected: number;
    high: number;
    medium: number;
    low: number;
    ambiguous: number;
    responses: number;
    discarded: number;
    possibleDuplicates: number;
    includedTi: number;
    tiWithAttention: number;
    requiresReview: number;
    excludedOutOfScope: number;
    excludedNotRelevant: number;
    excludedDuplicates: number;
    excludedPendingIdentification?: number;
    tiResponsesDetected: number;
    tiResponsesLinkedAutomatically: number;
    tiResponsesLinkedManually: number;
    tiResponsesPending: number;
    tiResponsesUnrelated: number;
  };
  format: string;
  invalidDates: number;
};

export type CommitRow = {
  candidateId: string;
  selected: boolean;
  categoryLabel?: string;
  contextualization?: string;
  teacherId?: string | null;
};

export type CommitResult = {
  analyzed: number;
  detected: number;
  confirmed: number;
  saved: number;
  duplicateMessages: number;
  rejected: number;
  responsesSaved: number;
  importId: string | null;
  duplicateConversation: boolean;
  responsesLinkedAutomatically?: number;
  responsesLinkedManually?: number;
  responsesMarkedUnrelated?: number;
  responsesPending?: number;
};

type ManualSenderMapping = { sender: string; teacherId: string };

async function catalogs(manualSenderMappings: ManualSenderMapping[] = []) {
  const [staffRows, profileRows, categoryRows, teacherRows, aliasRows, phoneRows, senderConfig] = await Promise.all([
    db.select({ fullName: staffDirectory.fullName }).from(staffDirectory).where(eq(staffDirectory.active, true)).limit(2000),
    db.select({ fullName: profiles.fullName, role: profiles.role }).from(profiles).where(eq(profiles.active, true)).limit(2000),
    db.select({ id: categories.id, name: categories.name }).from(categories).where(eq(categories.active, true)).limit(500),
    db.select({ id: teachers.id, fullName: teachers.fullName, normalizedName: teachers.normalizedName }).from(teachers).where(eq(teachers.active, true)).limit(2000),
    db.select({ teacherId: teacherAliases.teacherId, alias: teacherAliases.alias, normalizedAlias: teacherAliases.normalizedAlias }).from(teacherAliases).limit(5000),
    db.select({ teacherId: teacherPhones.teacherId, normalizedNumber: teacherPhones.normalizedNumber })
      .from(teacherPhones).innerJoin(teachers, eq(teachers.id, teacherPhones.teacherId))
      .where(and(eq(teacherPhones.active, true), eq(teachers.active, true))).limit(5000),
    getSenderCatalogConfig(),
  ]);

  // El directorio general no define por sí solo quién es TI: se exige perfil
  // admin/tecnico o alias TI configurado/verificado.
  const mappedTeacherIds = new Set(manualSenderMappings.map((mapping) => mapping.teacherId));
  if ([...mappedTeacherIds].some((id) => !teacherRows.some((teacher) => teacher.id === id))) {
    throw errors.badRequest("Uno de los docentes seleccionados no está activo en el catálogo");
  }
  const manualAliasOwners = new Map<string, string>();
  for (const mapping of manualSenderMappings) {
    const parsedPhone = phoneInputSchema.safeParse(mapping.sender);
    const aliasKey = parsedPhone.success
      ? `tel:${normalizeWhatsAppPhone(mapping.sender)}`
      : `name:${normalize(mapping.sender)}`;
    const owner = manualAliasOwners.get(aliasKey);
    if (owner && owner !== mapping.teacherId) {
      throw errors.badRequest("Un remitente no puede vincularse a más de un docente en la misma revisión");
    }
    manualAliasOwners.set(aliasKey, mapping.teacherId);
    if (parsedPhone.success) {
      const activeOwner = phoneRows.find((phone) =>
        phone.normalizedNumber === normalizeWhatsAppPhone(mapping.sender));
      if (activeOwner && activeOwner.teacherId !== mapping.teacherId) {
        throw errors.conflict("Ese teléfono ya está asociado a otro docente activo");
      }
    }
  }
  const manualAliases = manualSenderMappings.map((mapping) => ({
    teacherId: mapping.teacherId,
    alias: mapping.sender,
    normalizedAlias: normalize(mapping.sender),
  }));
  const effectiveAliases = [
    ...aliasRows.filter((alias) => !manualAliases.some((manual) => manual.normalizedAlias === alias.normalizedAlias)),
    ...manualAliases,
  ];
  const senderCatalog = buildSenderCatalog({
    teachers: teacherRows,
    aliases: effectiveAliases,
    teacherPhones: phoneRows,
    tiAliases: [
      ...senderConfig.tiAliases,
      ...profileRows.filter((row) => row.role === "admin" || row.role === "tecnico").map((row) => row.fullName),
    ],
    otherAreaAliases: senderConfig.otherAreaAliases,
  });

  return {
    staffNames: new Set([...staffRows, ...profileRows].map((row) => normalize(row.fullName))),
    tiStaffNames: tiStaffNameSet(senderCatalog),
    categoryNames: new Set(categoryRows.map((row) => row.name)),
    categoryIds: new Map(categoryRows.map((row) => [row.name, row.id])),
    teacherRows,
    aliasRows: effectiveAliases,
    senderCatalog,
  };
}

export async function createImportPreview(input: {
  text: string;
  sourceName: string;
  channel: "whatsapp_txt" | "texto_pegado";
  conversationKey?: string;
  manualSenderMappings?: ManualSenderMapping[];
}): Promise<ImportPreview> {
  const [{ staffNames, tiStaffNames, categoryNames, teacherRows, aliasRows, senderCatalog }, windowMinutes, engine, tiScope] = await Promise.all([
    catalogs(input.manualSenderMappings), getContextWindowMinutes(), getClassifierEngine(), getTiScopeConfig(),
  ]);
  const parsed = parseConversation(input.text, { conversationKey: input.conversationKey });
  const identities = identifyMessages(parsed.messages, senderCatalog);
  const classifyOptions = {
    staffNames, tiStaffNames, windowMinutes, senderCatalog, conversationKey: input.conversationKey,
  };
  // V3 permanece intacto como línea base; el flag decide qué motor se ejecuta.
  const classified = engine === "v4"
    ? await classifyV4(parsed.messages, { ...classifyOptions, scope: tiScope })
    : classify(parsed.messages, classifyOptions);

  const normalizedValues = [...new Set(classified.map((row) => normalize(row.originalMessage)))].slice(0, 500);
  const existing = normalizedValues.length
    ? await db.select({ normalizedMessage: incidents.normalizedMessage, requesterName: incidents.requesterName })
      .from(incidents).where(inArray(incidents.normalizedMessage, normalizedValues)).limit(5000)
    : [];
  const duplicateKeys = new Set(existing.map((row) => `${normalize(row.requesterName)}|${row.normalizedMessage ?? ""}`));
  const isDuplicate = (sender: string, text: string): boolean =>
    duplicateKeys.has(`${normalize(sender)}|${normalize(text)}`);
  const identityByPosition = new Map(parsed.messages.map((message, index) => [message.position, identities[index]]));

  const toCandidate = (row: (typeof classified)[number]): PreviewCandidate => {
    const match = matchTeacher(row.requesterName, teacherRows, aliasRows);
    const identity = identityByPosition.get(row.position);
    const phoneMatch = identity?.role === "docente"
      && identity.reason === "Docente reconocido por número de WhatsApp activo exacto."
      ? teacherRows.find((teacher) => teacher.id === identity.teacherId)
      : undefined;
    const phoneSuggestion = phoneMatch
      ? { teacherId: phoneMatch.id, fullName: phoneMatch.fullName, method: "telefono", score: 100 } as const
      : null;
    const candidateId = stableMessageFingerprint({
      date: row.date, time: row.time, sender: row.requesterName, text: row.originalMessage,
      conversationKey: input.conversationKey, position: row.position,
    });
    return {
      candidateId,
      position: row.position,
      date: row.date,
      time: row.time,
      requesterName: row.requesterName,
      requesterKind: requesterKindFromSenderRole(identity?.role),
      originalMessage: row.originalMessage,
      fragments: row.fragments,
      categoryLabel: row.categoryLabel,
      displayCategoryLabel: row.displayCategoryLabel,
      contextualization: row.contextualization,
      contextOrigin: row.contextOrigin,
      contextTemplateId: row.contextTemplateId ?? null,
      confidence: row.confidence,
      explanation: row.explanation,
      matchedCategories: row.matchedCategories,
      ambiguous: row.ambiguous,
      suggestedStatus: row.suggestedStatus,
      responses: row.responses.map((response) => ({ ...response, associationSource: "automatic" as const })),
      teacherId: phoneSuggestion?.teacherId ?? (match.autoLink ? match.suggestion?.teacherId ?? null : null),
      teacherSuggestion: phoneSuggestion ?? match.suggestion,
      teacherCandidates: phoneSuggestion
        ? [phoneSuggestion, ...match.suggestions.filter((item) => item.teacherId !== phoneSuggestion.teacherId)]
        : match.suggestions,
      teacherName: phoneSuggestion?.fullName ?? (match.autoLink ? match.suggestion?.fullName ?? null : null),
      requestType: row.requestType,
      inclusionStatus: row.inclusionStatus,
      inclusionReason: row.inclusionReason,
      tiTopics: row.scope.tiTopics,
      nonTiTopics: row.scope.nonTiTopics,
      mixed: row.scope.mixed,
      possibleDuplicate: isDuplicate(row.requesterName, row.originalMessage),
      selected: row.selected,
    };
  };

  const candidates = classified
    .filter((row) => !row.excluded && categoryNames.has(row.categoryLabel))
    .map(toCandidate);

  const responseOwners = new Map<string, PreviewCandidate[]>();
  for (const candidate of candidates) {
    for (const response of candidate.responses) {
      const owners = responseOwners.get(response.id) ?? [];
      owners.push(candidate);
      responseOwners.set(response.id, owners);
    }
  }
  for (const [messageId, owners] of responseOwners) {
    if (owners.length < 2) continue;
    for (const candidate of owners) {
      candidate.responses = candidate.responses.filter((response) => response.id !== messageId);
      candidate.contextualization = "Pendiente de revisión manual.";
      candidate.contextOrigin = "REVISION_MANUAL";
      candidate.contextTemplateId = null;
      candidate.suggestedStatus = "pendiente";
      candidate.explanation = `${explanationWithContextOrigin(candidate.explanation, "REVISION_MANUAL")} La respuesta TI coincide con varias incidencias y requiere decisión humana.`;
    }
  }

  const automaticallyLinkedResponseIds = new Set(candidates.flatMap((candidate) => candidate.responses.map((response) => response.id)));
  const tiMessages = parsed.messages.filter((message, index) =>
    message.kind === "chat" && identityByPosition.get(message.position)?.role === "ti");
  const unlinkedResponses: UnlinkedResponse[] = tiMessages
    .filter((message) => !automaticallyLinkedResponseIds.has(message.id))
    .map((message) => {
      const responseType = classifyTiResponse(message.text);
      const responseTime = limaDateTime(message.dateString, message.time).getTime();
      const related = candidates.flatMap((candidate) => {
        const reportTime = limaDateTime(candidate.date, candidate.time).getTime();
        const minutesAfterReport = (responseTime - reportTime) / 60_000;
        if (minutesAfterReport <= 0) return [];
        const topicMatch = sharedTokens(candidate.originalMessage, message.text).length > 0;
        const reportLocation = extractLocation(candidate.originalMessage);
        const responseLocation = extractLocation(message.text);
        const locationMatch = Boolean(reportLocation && responseLocation && normalize(reportLocation) === normalize(responseLocation));
        if (!topicMatch && !locationMatch) return [];
        return [{ candidateId: candidate.candidateId, minutesAfterReport: Math.round(minutesAfterReport * 10) / 10 }];
      }).sort((a, b) => a.minutesAfterReport - b.minutesAfterReport);
      const inWindow = related.filter((item) => item.minutesAfterReport <= 10);
      let reason: string;
      if (!responseType) {
        reason = "Respuesta breve o sin contenido técnico suficiente para contextualizar.";
      } else if (inWindow.length > 1) {
        reason = "Puede corresponder a más de una incidencia simultánea; requiere decisión humana.";
      } else if (related.length && related[0].minutesAfterReport > 10) {
        reason = `La incidencia sugerida ocurrió ${related[0].minutesAfterReport} minutos antes; supera la ventana automática de 10 minutos.`;
      } else if (!related.length) {
        reason = "No se encontró relación temática o de ubicación con una incidencia anterior.";
      } else {
        reason = "La correlación automática no tuvo evidencia suficiente; requiere decisión humana.";
      }
      return {
        id: message.id,
        position: message.position,
        date: message.dateString,
        time: message.time,
        sender: message.sender,
        text: message.text,
        responseType,
        suggestedCandidates: related,
        reason,
      };
    });

  const excluded: ExcludedMessage[] = classified
    .filter((row) => row.excluded || !categoryNames.has(row.categoryLabel))
    .map((row) => ({
      position: row.position,
      date: row.date,
      time: row.time,
      sender: row.requesterName,
      originalMessage: row.originalMessage,
      status: row.excluded ? row.inclusionStatus : "fuera_alcance" as ScopeStatus,
      reason: categoryNames.has(row.categoryLabel)
        ? row.inclusionReason
        : `La categoría ${row.categoryLabel} no está activa en el catálogo; requiere revisión.`,
    }));

  const classifiedIds = new Set(classified.flatMap((row) => [
    row.id,
    ...(row.fragments ?? []).map((fragment) => fragment.id),
  ]));
  for (const message of parsed.messages) {
    if (classifiedIds.has(message.id)) continue;
    const role = detectRole(message, staffNames);
    const identity = identityByPosition.get(message.position);
    const senderRole = identity?.role ?? "desconocido";

    let status: ExcludedMessage["status"] = "no_pertinente";
    let reason: string;
    if (message.kind === "system") {
      reason = "Mensaje del sistema o eliminado; no es una solicitud.";
    } else if (isAnnouncement(message.text)) {
      status = "no_pertinente";
      reason = "Comunicado institucional evaluado por el asunto completo; no es una incidencia.";
    } else if (isOutOfScopeSubject(message.text)) {
      status = "fuera_alcance";
      reason = "Asunto administrativo ajeno a TI (materiales, mobiliario, limpieza, apertura o programación).";
    } else if (senderRole === "ti") {
      reason = "Personal TI identificado por catálogo; sus mensajes sólo contextualizan y no generan incidencias.";
    } else if (senderRole === "otra_area") {
      status = "fuera_alcance";
      reason = "Otra área institucional identificada por catálogo; se excluye del perfil Incidencias TI.";
    } else if (senderRole === "desconocido") {
      status = "pendiente_identificacion";
      reason = "Remitente no identificado en catálogos institucionales; no se selecciona automáticamente.";
    } else if (role === "agradecimiento") {
      reason = "Agradecimiento aislado sin solicitud TI.";
    } else if (["seguimiento", "respuesta", "confirmacion", "ack"].includes(role)) {
      reason = "Respuesta sin solicitud TI propia; se conserva como contexto.";
    } else {
      reason = "Mensaje no pertinente para el perfil Incidencias TI.";
    }
    excluded.push({
      position: message.position,
      date: message.dateString,
      time: message.time,
      sender: message.sender,
      originalMessage: message.text,
      status,
      reason,
    });
  }

  for (const row of excluded) {
    if (isDuplicate(row.sender, row.originalMessage)) {
      row.status = "duplicado";
      row.reason = `Posible duplicado. ${row.reason}`;
    }
  }
  excluded.sort((a, b) => a.position - b.position);

  const reasonCounts = new Map<string, number>();
  for (const row of excluded) {
    const key = `${row.status}\u0000${row.reason}`;
    reasonCounts.set(key, (reasonCounts.get(key) ?? 0) + 1);
  }
  const excludedReasons = [...reasonCounts].map(([key, count]) => {
    const [status, reason] = key.split("\u0000");
    return { status, reason, count };
  }).sort((a, b) => b.count - a.count || a.status.localeCompare(b.status));

  const contentHash = sha256(input.text);
  const sourceName = sanitizeFilename(input.sourceName);
  const token = createPreview({
    sourceName,
    channel: input.channel,
    totalMessages: parsed.messages.length,
    contentHash,
    conversationKey: input.conversationKey,
    candidates,
    excluded,
    unlinkedResponses,
    manualSenderMappings: input.manualSenderMappings ?? [],
    excludedReasons,
    format: parsed.detectedFormat,
    invalidDates: parsed.invalidDates,
  });

  return {
    token,
    sourceName,
    channel: input.channel,
    totalMessages: parsed.messages.length,
    contentHash,
    conversationKey: input.conversationKey,
    candidates,
    excluded,
    unlinkedResponses,
    excludedReasons,
    stats: {
      analyzed: parsed.messages.length,
      detected: candidates.length,
      high: candidates.filter((row) => row.confidence === "alta").length,
      medium: candidates.filter((row) => row.confidence === "media").length,
      low: candidates.filter((row) => row.confidence === "baja").length,
      ambiguous: candidates.filter((row) => row.ambiguous).length,
      responses: candidates.reduce((sum, row) => sum + row.responses.length, 0),
      discarded: parsed.messages.length - candidates.length,
      possibleDuplicates: candidates.filter((row) => row.possibleDuplicate).length + excluded.filter((row) => row.status === "duplicado").length,
      includedTi: candidates.filter((row) => row.inclusionStatus === "ti_detectada").length,
      tiWithAttention: candidates.filter((row) => row.responses.some((response) => response.isStaff)).length,
      requiresReview: candidates.filter((row) => row.inclusionStatus === "requiere_revision" || row.ambiguous || row.possibleDuplicate).length,
      excludedOutOfScope: excluded.filter((row) => row.status === "fuera_alcance").length,
      excludedNotRelevant: excluded.filter((row) => row.status === "no_pertinente").length,
      excludedDuplicates: excluded.filter((row) => row.status === "duplicado").length,
      excludedPendingIdentification: excluded.filter((row) => row.status === "pendiente_identificacion").length,
      tiResponsesDetected: tiMessages.length,
      tiResponsesLinkedAutomatically: automaticallyLinkedResponseIds.size,
      tiResponsesLinkedManually: 0,
      tiResponsesPending: unlinkedResponses.length,
      tiResponsesUnrelated: 0,
    },
    format: parsed.detectedFormat,
    invalidDates: parsed.invalidDates,
  };
}

type StoredPreview = Omit<ImportPreview, "token"> & { manualSenderMappings: ManualSenderMapping[] };

function classifierMetadata(explanation: string): {
  classifierVersion: string;
  dictionaryVersion: string;
  templatesVersion: string;
  contextOrigin: ContextOrigin | null;
} {
  // Formato V4: [motor|diccionario|plantillas|origen]; V3 conserva [motor|diccionario].
  const match = /\[([^\]|]*)\|([^\]|]*)(?:\|([^\]|]*))?(?:\|([^\]]*))?\]/.exec(explanation);
  const origin = match?.[4];
  return {
    classifierVersion: match?.[1] || CLASSIFIER_VERSION,
    dictionaryVersion: match?.[2] || "desconocida",
    templatesVersion: match?.[3] || "desconocida",
    contextOrigin: origin === "SOLUCION_REAL" || origin === "CONTEXTO_REAL" || origin === "PLANTILLA_GENERICA" || origin === "REVISION_MANUAL"
      ? origin
      : null,
  };
}

function detectedConcepts(explanation: string): string[] {
  return [...new Set([...explanation.matchAll(/Concepto «([^»]+)»/g)].map((match) => match[1]))];
}

function explanationWithContextOrigin(explanation: string, origin: ContextOrigin | null | undefined): string {
  if (!origin) return explanation;
  return explanation.replace(/\[([^\]|]*\|[^\]|]*\|[^\]|]*\|)[^\]]*\]/, `[$1${origin}]`);
}

async function recordHumanFeedback(
  rows: Array<PreviewCandidate & { selected: boolean }>,
  originals: Map<string, PreviewCandidate>,
  actorId: string | undefined,
  importId: string | null,
): Promise<void> {
  const reviewed = rows.filter((row) => row.selected && originals.has(row.candidateId));
  if (!reviewed.length) return;
  const reviewer = actorId
    ? (await db.select({ fullName: profiles.fullName }).from(profiles).where(eq(profiles.id, actorId)).limit(1))[0]
    : undefined;
  const reviewerName = reviewer?.fullName ?? "revisor no identificado";

  for (const row of reviewed) {
    const original = originals.get(row.candidateId)!;
    const metadata = classifierMetadata(original.explanation);
    const categoryChanged = original.categoryLabel !== row.categoryLabel;
    const templateChanged = Boolean(row.contextualization) && row.contextualization !== original.contextualization;

    if (categoryChanged) {
      await feedbackRepository.record({
        originalText: row.originalMessage,
        originalHash: sha256(row.originalMessage),
        suggestedCategory: original.categoryLabel,
        correctedCategory: row.categoryLabel,
        reason: "Corrección humana al confirmar la importación.",
        concepts: detectedConcepts(original.explanation),
        ruleApplied: detectedConcepts(original.explanation).join(" + ") || "sin concepto",
        reviewerId: actorId ?? null,
        reviewerName,
        reviewedAt: new Date().toISOString(),
        classifierVersion: metadata.classifierVersion,
        dictionaryVersion: metadata.dictionaryVersion,
        suggestedTemplate: original.contextTemplateId ?? null,
        correctedTemplate: templateChanged ? row.contextualization : null,
        contextOrigin: original.contextOrigin ?? metadata.contextOrigin ?? null,
        candidateId: row.candidateId,
        importId,
      });
    }

    // La edición del texto de contexto se registra como corrección de plantilla.
    // Nunca modifica la plantilla del catálogo ni aplica cambios retroactivos.
    if (templateChanged) {
      await templateFeedbackRepository.record({
        originalText: row.originalMessage,
        suggestedText: original.contextualization,
        correctedText: row.contextualization,
        category: row.categoryLabel,
        contextOrigin: original.contextOrigin ?? metadata.contextOrigin ?? "REVISION_MANUAL",
        reviewerName,
        reviewedAt: new Date().toISOString(),
        classifierVersion: metadata.classifierVersion,
      });
    }
  }
}

export async function commitImport(
  token: string,
  incoming: CommitRow[],
  actorId?: string,
  responseDecisions: ResponseDecision[] = [],
  phoneAssociations: PhoneAssociationDecision[] = [],
): Promise<CommitResult> {
  const preview = consumePreview<StoredPreview>(token);
  const byId = new Map(preview.candidates.map((row) => [row.candidateId, row]));
  const chosen = new Map<string, CommitRow>();
  for (const row of incoming) {
    if (!byId.has(row.candidateId)) throw errors.badRequest("Uno de los candidatos no pertenece a la previsualización");
    if (chosen.has(row.candidateId)) throw errors.badRequest("Hay candidatos duplicados en la solicitud");
    chosen.set(row.candidateId, row);
  }
  const { categoryNames, categoryIds, teacherRows: activeTeacherRows } = await catalogs();
  const teacherById = new Map(activeTeacherRows.map((row) => [row.id, row.fullName]));
  const pendingResponseById = new Map(preview.unlinkedResponses.map((response) => [response.id, response]));
  const allowedMappings = new Set(preview.manualSenderMappings.map((mapping) => `${mapping.sender}\u0000${mapping.teacherId}`));
  for (const association of phoneAssociations) {
    if (!allowedMappings.has(`${association.sender}\u0000${association.teacherId}`)) {
      throw errors.badRequest("El número no coincide con una vinculación manual de esta previsualización");
    }
    const parsedPhone = phoneInputSchema.safeParse(association.sender);
    if (!parsedPhone.success) throw errors.badRequest("El remitente seleccionado no es un teléfono E.164 válido");
    if (!teacherById.has(association.teacherId)) {
      throw errors.badRequest("El docente seleccionado no está activo en el catálogo");
    }
  }
  const decisionIds = new Set<string>();
  const manualLinks = new Map<string, UnlinkedResponse[]>();
  let unrelatedCount = 0;
  for (const decision of responseDecisions) {
    if (decisionIds.has(decision.messageId)) throw errors.badRequest("Una respuesta TI sólo puede tener una decisión");
    decisionIds.add(decision.messageId);
    const response = pendingResponseById.get(decision.messageId);
    if (!response) throw errors.badRequest("Una respuesta no pertenece a esta previsualización");
    if (decision.action === "unrelated") {
      unrelatedCount += 1;
      continue;
    }
    if (!decision.candidateId || !byId.has(decision.candidateId)) {
      throw errors.badRequest("Selecciona una incidencia de esta previsualización");
    }
    const target = byId.get(decision.candidateId)!;
    if (limaDateTime(target.date, target.time).getTime() >= limaDateTime(response.date, response.time).getTime()) {
      throw errors.badRequest("Una respuesta TI sólo puede vincularse a una incidencia anterior");
    }
    const list = manualLinks.get(decision.candidateId) ?? [];
    list.push(response);
    manualLinks.set(decision.candidateId, list);
  }

  const finalRows = [...chosen.values()].map((row) => {
    const original = byId.get(row.candidateId)!;
    if (row.categoryLabel && !categoryNames.has(row.categoryLabel)) {
      throw errors.badRequest(`Categoría no autorizada: ${row.categoryLabel}`);
    }
    if (row.teacherId && !teacherById.has(row.teacherId)) {
      throw errors.badRequest("El docente indicado no existe en el catálogo");
    }
    const cleanedContext = row.contextualization === undefined
      ? original.contextualization
      : boundedText(4000).parse(row.contextualization);
    const linked = manualLinks.get(row.candidateId) ?? [];
    const responses = [
      ...original.responses,
      ...linked.map((response) => ({
        id: response.id,
        position: response.position,
        sender: response.sender,
        text: response.text,
        date: response.date,
        time: response.time,
        role: response.responseType === "SOLUCION_REAL" ? "confirmacion" : "respuesta",
        score: 10,
        uncertain: false,
        isStaff: true,
        associationSource: "manual" as const,
      })),
    ];
    const manualOrigin = linked.some((response) => response.responseType === "SOLUCION_REAL")
      ? "SOLUCION_REAL"
      : linked.some((response) => response.responseType === "CONTEXTO_REAL") ? "CONTEXTO_REAL" : original.contextOrigin;
    return {
      ...original,
      ...(row.categoryLabel ? { categoryLabel: row.categoryLabel } : {}),
      contextualization: cleanedContext,
      ...(row.teacherId !== undefined ? { teacherId: row.teacherId } : {}),
      ...(linked.length ? { contextOrigin: manualOrigin } : {}),
      ...(linked.length ? { explanation: explanationWithContextOrigin(original.explanation, manualOrigin) } : {}),
      responses,
      selected: row.selected,
    };
  });

  const confirmed = finalRows.filter((row) => row.selected);
  const result = await db.transaction(async (tx) => {
    const [createdImport] = await tx.insert(chatImports).values({
      sourceName: preview.sourceName,
      channel: preview.channel,
      contentHash: preview.contentHash,
      totalMessages: preview.totalMessages,
      candidateCount: confirmed.length,
      importedBy: actorId ?? null,
    }).onConflictDoNothing({ target: chatImports.contentHash }).returning({ id: chatImports.id });

    if (!createdImport) {
      return { analyzed: preview.totalMessages, detected: preview.candidates.length, confirmed: confirmed.length, saved: 0, duplicateMessages: 0, rejected: 0, responsesSaved: 0, importId: null, duplicateConversation: true };
    }

    for (const association of phoneAssociations) {
      const normalizedNumber = normalizeWhatsAppPhone(association.sender);
      const [existingPhone] = await tx.select({
        id: teacherPhones.id, teacherId: teacherPhones.teacherId,
      }).from(teacherPhones).where(and(
        eq(teacherPhones.normalizedNumber, normalizedNumber),
        eq(teacherPhones.active, true),
      )).limit(1);
      if (existingPhone) {
        if (existingPhone.teacherId !== association.teacherId) {
          throw errors.conflict("El número activo ya pertenece a otro docente");
        }
        continue;
      }
      const activePhones = await tx.select({ id: teacherPhones.id }).from(teacherPhones).where(and(
        eq(teacherPhones.teacherId, association.teacherId),
        eq(teacherPhones.active, true),
      ));
      const [createdPhone] = await tx.insert(teacherPhones).values({
        teacherId: association.teacherId,
        originalNumber: association.sender,
        normalizedNumber,
        isPrimary: activePhones.length === 0,
      }).onConflictDoNothing().returning({ id: teacherPhones.id });
      if (!createdPhone) throw errors.conflict("El número activo ya pertenece a otro docente");
    }

    let saved = 0;
    let duplicateMessages = 0;
    let responsesSaved = 0;
    for (const row of confirmed) {
      const incidentDate = limaDateTime(row.date, row.time);
      const messageHash = stableMessageFingerprint({
        date: row.date, time: row.time, sender: row.requesterName, text: row.originalMessage,
        conversationKey: preview.conversationKey, position: row.position,
      });
      const [incident] = await tx.insert(incidents).values({
        incidentDate,
        incidentTime: row.time,
        requesterName: row.teacherId
          ? teacherById.get(row.teacherId)!
          : phoneInputSchema.safeParse(row.requesterName).success ? "Docente sin identificar" : row.requesterName,
        requesterKind: row.requesterKind,
        origin: "importacion",
        teacherId: row.teacherId ?? null,
        originalMessage: row.originalMessage,
        normalizedMessage: normalize(row.originalMessage),
        messageHash,
        messagePosition: row.position,
        conversationKey: preview.conversationKey ?? null,
        categoryLabel: row.categoryLabel,
        categoryId: categoryIds.get(row.categoryLabel) ?? null,
        requestType: row.requestType as RequestType,
        confidenceLevel: row.confidence,
        confidenceExplanation: row.explanation,
        contextualization: row.contextualization || null,
        suggestedStatus: row.suggestedStatus,
        teacherMatch: row.teacherSuggestion ?? null,
        channel: preview.channel,
        importId: createdImport.id,
      }).onConflictDoNothing({ target: incidents.messageHash }).returning({ id: incidents.id });

      if (!incident) {
        duplicateMessages += 1;
        continue;
      }

      const [originalMessage] = await tx.insert(incidentMessages).values({
        incidentId: incident.id,
        senderName: row.requesterName,
        messageText: row.originalMessage,
        messageDate: incidentDate,
        messageTime: row.time,
        type: "reporte",
        contentHash: sha256(messageHash, "reporte"),
        isStaff: false,
        position: row.position,
      }).onConflictDoNothing().returning({ id: incidentMessages.id });

      for (const response of row.responses) {
        const responseDate = limaDateTime(response.date, response.time);
        const [storedMessage] = await tx.insert(incidentMessages).values({
          incidentId: incident.id,
          senderName: response.sender,
          messageText: response.text,
          messageDate: responseDate,
          messageTime: response.time,
          type: response.role === "confirmacion" ? "confirmacion" : response.role === "seguimiento" ? "seguimiento" : "respuesta",
          contentHash: sha256(messageHash, response.id, response.sender, response.text),
          isStaff: true,
          position: response.position,
        }).onConflictDoNothing().returning({ id: incidentMessages.id });
        if (!storedMessage) continue;
        await tx.insert(incidentResponses).values({
          incidentId: incident.id,
          messageId: storedMessage.id,
          responderName: response.sender,
          responseText: response.text,
          responseDate: responseDate,
          responseTime: response.time,
          associationConfidence: response.score >= 6 ? "alta" : response.score >= 3 ? "media" : "baja",
          associationSource: response.associationSource ?? "automatic",
          isUncertain: response.uncertain,
        });
        responsesSaved += 1;
      }

      await tx.insert(incidentHistory).values({
        incidentId: incident.id,
        actorId: actorId ?? null,
        action: "incidencia_importada",
        newValue: {
          categoryLabel: row.categoryLabel,
          confidence: row.confidence,
          explanation: row.explanation,
          sourceName: preview.sourceName,
          suggestedStatus: row.suggestedStatus,
          contextualization: row.contextualization || null,
          contextOrigin: row.contextOrigin ?? null,
          contextTemplateId: row.contextTemplateId ?? null,
          teacherId: row.teacherId ?? null,
          requesterKind: row.requesterKind,
          origin: "importacion",
          responsesAssociated: row.responses.length,
        },
        notes: originalMessage ? "Registro creado desde una importación revisada." : "Registro creado; el mensaje original ya existía.",
      });
      for (const response of row.responses.filter((item) => item.associationSource === "manual")) {
        await tx.insert(incidentHistory).values({
          incidentId: incident.id,
          actorId: actorId ?? null,
          action: "respuesta_vinculada_manual",
          newValue: { messageId: response.id, responseDate: response.date, responseTime: response.time },
          notes: "Asociación humana realizada durante la revisión de importación.",
        });
      }
      saved += 1;
    }
    await tx.update(chatImports).set({
      candidateCount: saved,
      duplicatesOmitted: duplicateMessages,
      rejectedCount: preview.candidates.length - confirmed.length,
    }).where(eq(chatImports.id, createdImport.id));
    const automaticResponseIds = new Set(confirmed.flatMap((row) =>
      row.responses.filter((response) => response.associationSource !== "manual").map((response) => response.id)));
    const manualResponseIds = new Set(confirmed.flatMap((row) =>
      row.responses.filter((response) => response.associationSource === "manual").map((response) => response.id)));
    return {
      analyzed: preview.totalMessages, detected: preview.candidates.length, confirmed: confirmed.length, saved,
      duplicateMessages, rejected: preview.candidates.length - confirmed.length, responsesSaved,
      importId: createdImport.id, duplicateConversation: false,
      responsesLinkedAutomatically: automaticResponseIds.size,
      responsesLinkedManually: manualResponseIds.size,
      responsesMarkedUnrelated: unrelatedCount,
      responsesPending: Math.max(0, preview.stats.tiResponsesDetected
        - automaticResponseIds.size - manualResponseIds.size - unrelatedCount),
    };
  });

  if (result.duplicateConversation) {
    throw errors.conflict("Esta conversación ya fue importada. No se guardaron registros duplicados.", result);
  }
  // Las correcciones se registran sólo tras un commit válido; nunca crean reglas globales.
  await recordHumanFeedback(finalRows, byId, actorId, result.importId);
  return result;
}
