import { CATEGORY_NAMES, requestTypeFor } from "../categories.js";
import { isAnnouncement, isOutOfScopeSubject, type MessageRole } from "../message-kind.js";
import type { Candidate, ClassifyOptions } from "../rules.js";
import type { TiScope } from "../ti-scope.js";
import type { Msg } from "../../importer/whatsapp.js";
import { analyzeConversation } from "./conversation.js";
import { contextualize } from "./contextualizer.js";
import { detect } from "./detector.js";
import { groupMessages } from "./grouping.js";
import { analyzeScope, DEFAULT_TI_SCOPE, normalizeScopeConfig } from "./scope.js";
import { buildSenderCatalog, identifySender, tiStaffNameSet, type SenderCatalog } from "./senders.js";
import {
  CLASSIFIER_VERSION,
  CONTEXT_WINDOW_MINUTES,
  type ConversationStage,
  type DictionarySnapshot,
  type ScopeConfig,
  type TemplateCatalog,
  type V4Decision,
} from "./types.js";

/**
 * Orquestación pura del motor V4.
 *
 * No importa repositorios ni el cliente de base de datos: recibe el diccionario
 * y el catálogo de plantillas ya resueltos. Así puede ejecutarse en pruebas y en
 * evaluaciones de sólo lectura sin `DATABASE_URL` y sin abrir Neon.
 */
export type V4PipelineOptions = ClassifyOptions & {
  dictionary: DictionarySnapshot;
  templates: TemplateCatalog;
  scope?: Partial<ScopeConfig>;
};

/** Alias amigable de sólo presentación; la categoría canónica sigue siendo OTHER_CATEGORY. */
export const GENERIC_SUPPORT_DISPLAY = "Solicitud de apoyo TI";

const STAGE_ROLE: Record<ConversationStage, MessageRole> = {
  reporte: "reporte",
  respuesta_ti: "respuesta",
  solicitud_ubicacion: "respuesta",
  desplazamiento: "seguimiento",
  accion_tecnica: "respuesta",
  seguimiento: "seguimiento",
  confirmacion_solucion: "confirmacion",
  no_relacionado: "no_relacionado",
};

function explanationFor(decision: V4Decision): string {
  const { detection, conversation, contextualization, dictionaryVersion, templatesVersion } = decision;
  const alternatives = detection.alternatives.slice(0, 3)
    .map((entry) => `${entry.category} (${entry.score}): ${entry.justification}`)
    .join(" | ");
  return `[${CLASSIFIER_VERSION}|${dictionaryVersion}|${templatesVersion}|${contextualization.origin}] ${detection.explanation} Alternativas: ${alternatives}. ${contextualization.explanation} ${conversation.explanation}`;
}

function toScope(decision: V4Decision): TiScope {
  return {
    status: decision.scope.status,
    reason: decision.scope.reason,
    tiTopics: decision.scope.tiTopics,
    nonTiTopics: decision.scope.nonTiTopics,
    mixed: decision.scope.mixed,
  };
}

function isSelected(decision: V4Decision): boolean {
  // Una solicitud general de apoyo es un candidato válido; el revisor decide.
  return decision.scope.status === "ti_detectada"
    && !decision.detection.ambiguous
    && decision.detection.confidence !== "baja";
}

function decide(
  message: Msg,
  options: {
    dictionary: DictionarySnapshot;
    templates: TemplateCatalog;
    scope: ScopeConfig;
    staffNames: ReadonlySet<string>;
    tiStaffNames: ReadonlySet<string>;
    windowMinutes: number;
    senderCatalog: SenderCatalog;
    messages: readonly Msg[];
    index: number;
    scanFromIndex?: number;
    windowStart?: Date;
  },
): V4Decision | null {
  // Comunicados y asuntos administrativos se descartan por el asunto completo,
  // antes de cualquier clasificación por palabras clave.
  if (isAnnouncement(message.text) || isOutOfScopeSubject(message.text)) return null;
  const detection = detect(message.text, options.dictionary);
  if (!detection) return null;

  const conversation = analyzeConversation(options.messages, options.index, {
    staffNames: options.staffNames,
    tiStaffNames: options.tiStaffNames,
    windowMinutes: options.windowMinutes,
    senderCatalog: options.senderCatalog,
    categoryLabel: detection.categoryLabel,
    topicTerms: detection.concepts.map((concept) => concept.matchedTerm),
    scanFromIndex: options.scanFromIndex,
    windowStart: options.windowStart,
  });
  const scope = analyzeScope(detection, {
    config: options.scope,
    tiAttendance: conversation.tiAttendance,
    tiAttendanceReason: conversation.tiAttendanceReason,
  });
  const contextualization = contextualize(message, conversation, detection, options.templates);

  return {
    detection,
    scope,
    conversation,
    contextualization,
    version: CLASSIFIER_VERSION,
    dictionaryVersion: options.dictionary.version,
    templatesVersion: options.templates.version,
  };
}

/** Convierte V4 al contrato `Candidate[]` que ya consume import-service. */
export function classifyWithCatalog(messages: Msg[], options: V4PipelineOptions): Candidate[] {
  const { dictionary, templates } = options;
  const scopeConfig = normalizeScopeConfig({ ...DEFAULT_TI_SCOPE, ...options.scope });
  const staffNames = options.staffNames ?? new Set<string>();
  const senderCatalog = options.senderCatalog ?? buildSenderCatalog({});
  const tiStaffNames = options.tiStaffNames ?? tiStaffNameSet(senderCatalog);
  // El límite duro de 10 minutos se aplica siempre, incluso si el setting es mayor.
  const windowMinutes = Math.min(options.windowMinutes ?? CONTEXT_WINDOW_MINUTES, CONTEXT_WINDOW_MINUTES);
  const rows: Candidate[] = [];
  const groups = groupMessages(messages, { dictionary, staffNames, windowMinutes });

  for (const group of groups) {
    // Gate de remitente ANTES de agrupar/clasificar: sólo un docente reconocido
    // por catálogo puede generar una incidencia.
    if (identifySender(group.first.sender, senderCatalog).role !== "docente") continue;
    const message: Msg = { ...group.first, text: group.text };
    const decision = decide(message, {
      dictionary,
      templates,
      scope: scopeConfig,
      staffNames,
      tiStaffNames,
      windowMinutes,
      senderCatalog,
      messages,
      index: group.startIndex,
      scanFromIndex: group.endIndex,
      windowStart: group.first.date,
    });
    if (!decision) continue;

    const { detection, conversation, contextualization, scope } = decision;
    const excluded = scope.status === "fuera_alcance" || scope.status === "no_pertinente";
    rows.push({
      id: group.first.id || `${group.first.position}-${group.first.sender}-${group.startIndex}`,
      position: group.first.position,
      date: group.first.dateString,
      time: group.first.time,
      requesterName: group.first.sender,
      originalMessage: group.text,
      fragments: group.fragments.map((fragment) => ({
        id: fragment.id,
        position: fragment.position,
        date: fragment.dateString,
        time: fragment.time,
        sender: fragment.sender,
        text: fragment.text,
      })),
      categoryLabel: detection.categoryLabel,
      displayCategoryLabel: detection.generic ? GENERIC_SUPPORT_DISPLAY : detection.categoryLabel,
      requestType: requestTypeFor(detection.categoryLabel),
      contextualization: contextualization.text,
      contextOrigin: contextualization.origin,
      contextTemplateId: contextualization.templateKey,
      confidence: detection.confidence,
      explanation: explanationFor(decision),
      matchedCategories: CATEGORY_NAMES.filter((name) => detection.matchedCategories.includes(name)),
      ambiguous: detection.ambiguous || scope.mixed,
      role: "reporte",
      suggestedStatus: contextualization.resolved ? "resuelto" : conversation.suggestedStatus,
      responses: conversation.links.map((link) => ({
        id: link.messageId,
        position: link.position,
        sender: link.sender,
        text: link.text,
        date: link.date,
        time: link.time,
        role: STAGE_ROLE[link.stage],
        score: link.score,
        uncertain: link.uncertain,
        isStaff: link.isStaff,
      })),
      associationUncertain: conversation.uncertain,
      selected: isSelected(decision) && !excluded,
      reason: explanationFor(decision),
      scope: toScope(decision),
      inclusionStatus: scope.status,
      inclusionReason: scope.reason,
      excluded,
    });
  }

  // Un mensaje puede generar una sola fila aunque coincida con varios conceptos.
  const seen = new Set<string>();
  return rows.filter((row) => {
    if (seen.has(row.id)) return false;
    seen.add(row.id);
    return true;
  });
}
