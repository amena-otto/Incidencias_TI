import "dotenv/config";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { classifyWithCatalog, GENERIC_SUPPORT_DISPLAY } from "../src/classifier/v4/pipeline.js";
import { seedDictionary } from "../src/classifier/v4/dictionary.js";
import { seedTemplates } from "../src/classifier/v4/template-seed.js";
import { buildSenderCatalog, identifyMessages, tiStaffNameSet } from "../src/classifier/v4/senders.js";
import { CLASSIFIER_VERSION, CONTEXT_WINDOW_MINUTES } from "../src/classifier/v4/types.js";
import { normalize } from "../src/lib/text.js";
import { isAnnouncement, isOutOfScopeSubject } from "../src/classifier/message-kind.js";
import { parseConversation } from "../src/importer/whatsapp.js";
import { env } from "../src/config/env.js";
import type { Candidate } from "../src/classifier/rules.js";

/** Lista de alias desde variables de entorno (coma, punto y coma o salto de línea). */
function envAliases(value: string | undefined): string[] {
  if (!value) return [];
  return value.split(/[,\n;]/).map((item) => item.trim()).filter(Boolean);
}

/**
 * Evaluación de noviembre contra el Excel institucional (60 filas).
 *
 * Sólo lee `noviembre.txt`, el CSV de referencia y el informe local anterior.
 * No abre conexiones a Neon ni modifica datos históricos: el clasificador se
 * ejecuta con el diccionario y las plantillas semilla en memoria, aplicando el
 * catálogo de docentes del propio Excel como remitentes reconocidos.
 */

type ReferenceRow = {
  date: string;
  time: string;
  teacher: string;
  message: string;
  category: string;
  context: string;
};

type CandidateView = {
  position: number;
  date: string;
  time: string;
  sender: string;
  category: string;
  confidence: string;
  scope: string;
  origin: string;
  contextualization: string;
  originalMessage: string;
  status: string;
  fragments: number;
  responses: Array<{ id: string; sender: string; time: string; role: string; text: string }>;
  ambiguous: boolean;
};

type EvaluationRow = ReferenceRow & {
  isoDate: string;
  expectedCategory: string | null;
  expectedDisplay: string | null;
  messageAvailableInTxt: boolean;
  before: CandidateView | null;
  candidate: CandidateView | null;
  matchedCategory: boolean | null;
  referenceSuggestsResolution: boolean;
  referenceSuggestsFuture: boolean;
  realSolution: boolean;
  templateUsed: boolean;
  manualReview: boolean;
  flags: string[];
};

const CATEGORY_MAP: Record<string, string> = {
  "red e internet": "TI · Redes e Internet",
  "equipos audiovisuales": "TI · Equipos audiovisuales",
  hardware: "TI · Hardware y periféricos",
  "sistemas y plataformas": "TI · Software y plataformas",
  "marcacion y asistencia": "Asistencia · Marcación y asistencia",
  impresoras: "TI · Impresoras",
  electricidad: "Infraestructura · Electricidad y mantenimiento",
  "apertura y acceso": "Operaciones · Apertura y acceso a ambientes",
  mobiliario: "Operaciones · Mobiliario y materiales",
  laboratorios: "Operaciones · Programación de laboratorios",
  limpieza: "Operaciones · Limpieza y ambiente",
};

const RESOLUTION_HINT = /\b(?:se\s+(?:resolvi|solucion|confirm|revis|regulari|reconect|reinici|configur|verific|cambi|instal|actualiz|agreg|subi|levant|encontr)|regularizaci[oó]n|se\s+le\s+(?:marc|registr|regulari)|ya\s+(?:qued|funciona|conecta)|se\s+encontr[oó]|se\s+llev[oó])/i;
const FUTURE_HINT = /\b(?:se\s+(?:regularizara|marcara|revisara|solucionara|coordinara|procedera|atendera|programara)|en\s+el\s+transcurso|queda\s+pendiente|se\s+va\s+a|vamos\s+a|voy\s+a)\b/i;

function displayCategory(value: string): string {
  const parts = value.split("·");
  return (parts.length > 1 ? parts.slice(1).join("·") : value).trim();
}

function splitCsv(line: string): string[] {
  const out: string[] = [];
  let current = "";
  let quoted = false;
  for (let index = 0; index < line.length; index += 1) {
    const char = line[index];
    if (char === '"') {
      if (quoted && line[index + 1] === '"') { current += '"'; index += 1; } else quoted = !quoted;
    } else if (char === "," && !quoted) { out.push(current); current = ""; } else current += char;
  }
  out.push(current);
  return out;
}

function readReference(path: string): ReferenceRow[] {
  const lines = readFileSync(path, "utf8").replace(/^\uFEFF/, "").split(/\r?\n/).filter((line) => line.trim());
  return lines.slice(1).map((line) => {
    const [date, time, teacher, message, category, context] = splitCsv(line);
    return { date, time, teacher, message, category, context: context ?? "" };
  });
}

function expectedCategoryOf(label: string): string | null {
  return CATEGORY_MAP[normalize(label)] ?? null;
}

function senderMatches(teacher: string, sender: string): boolean {
  const left = normalize(teacher);
  const right = normalize(sender);
  if (!left || !right) return false;
  if (left === right) return true;
  return left.split(" ")[0] === right.split(" ")[0];
}

function isoDateOf(row: ReferenceRow): string {
  const [day, month, year] = row.date.split("/");
  return `${year}-${month}-${day}`;
}

function viewOf(candidate: Candidate): CandidateView {
  return {
    position: candidate.position,
    date: candidate.date,
    time: candidate.time,
    sender: candidate.requesterName,
    category: candidate.categoryLabel,
    confidence: candidate.confidence,
    scope: candidate.inclusionStatus,
    origin: candidate.contextOrigin ?? "DESCONOCIDO",
    contextualization: candidate.contextualization,
    originalMessage: candidate.originalMessage,
    status: candidate.suggestedStatus,
    fragments: candidate.fragments?.length ?? 1,
    responses: candidate.responses?.map((response) => ({
      id: response.id,
      sender: response.sender,
      time: response.time,
      role: response.role,
      text: response.text,
    })) ?? [],
    ambiguous: candidate.ambiguous,
  };
}

function findAfterCandidate(candidates: Candidate[], row: ReferenceRow, isoDate: string): CandidateView | null {
  // Fragmentos agrupados: la fila del Excel puede corresponder a un fragmento
  // posterior al primero, así que se busca la fecha/hora dentro del grupo.
  const found = candidates.find((candidate) =>
    (candidate.date === isoDate && candidate.time === row.time && senderMatches(row.teacher, candidate.requesterName))
    || candidate.fragments?.some((fragment) =>
      fragment.date === isoDate && fragment.time === row.time && senderMatches(row.teacher, fragment.sender)))
    ?? null;
  return found ? viewOf(found) : null;
}

function findBeforeCandidate(rows: Array<{ candidate?: CandidateView | null }>, row: ReferenceRow, isoDate: string): CandidateView | null {
  return rows.find((entry) => {
    const candidate = entry.candidate;
    if (!candidate) return false;
    return candidate.date === isoDate && candidate.time === row.time && senderMatches(row.teacher, candidate.sender);
  })?.candidate ?? null;
}

function reasonFor(role: string, text: string): { status: string; reason: string } | null {
  if (isAnnouncement(text)) {
    return { status: "no_pertinente", reason: "Comunicado institucional por asunto completo" };
  }
  if (isOutOfScopeSubject(text)) {
    return { status: "fuera_alcance", reason: "Asunto administrativo ajeno a TI" };
  }
  if (role === "ti") {
    return { status: "no_pertinente", reason: "Personal TI: sólo contextualiza, no genera incidencias" };
  }
  if (role === "otra_area") {
    return { status: "fuera_alcance", reason: "Otra área institucional" };
  }
  if (role === "desconocido") {
    return { status: "pendiente_identificacion", reason: "Remitente no identificado en catálogos" };
  }
  return null;
}

function main(): void {
  const root = resolve(process.cwd(), "..");
  const sourcePath = resolve(root, "noviembre.txt");
  const reportsDir = resolve(process.cwd(), "reports");
  const referencePath = resolve(reportsDir, "excel-noviembre-reference.csv");
  const beforePath = resolve(reportsDir, "noviembre-eval.json");
  const parsed = parseConversation(readFileSync(sourcePath, "utf8"));
  const reference = readReference(referencePath);
  const dictionary = seedDictionary();
  const templates = seedTemplates();

  const baseline = existsSync(beforePath)
    ? JSON.parse(readFileSync(beforePath, "utf8")) as { summary?: Record<string, number>; rows?: Array<{ candidate?: CandidateView | null }> }
    : null;
  const beforeSummary = baseline?.summary ?? null;
  const beforeRows = baseline?.rows ?? [];

  // Sin base de datos: los docentes del Excel son el catálogo reconocido.
  const senderCatalog = buildSenderCatalog({
    teachers: [...new Set(reference.map((row) => row.teacher))].map((name, index) => ({
      id: `excel-${index + 1}`,
      fullName: name,
      normalizedName: normalize(name),
    })),
    tiAliases: envAliases(env.TI_STAFF_ALIASES),
    otherAreaAliases: envAliases(env.OTHER_AREA_ALIASES),
  });
  const identities = identifyMessages(parsed.messages, senderCatalog);
  const tiStaffNames = tiStaffNameSet(senderCatalog);

  const candidates = classifyWithCatalog(parsed.messages, {
    dictionary,
    templates,
    staffNames: tiStaffNames,
    tiStaffNames,
    senderCatalog,
    windowMinutes: CONTEXT_WINDOW_MINUTES,
  });
  const tiMessages = parsed.messages.filter((message, index) => message.kind === "chat" && identities[index].role === "ti");
  const linkedResponseIds = new Set(candidates.flatMap((candidate) => candidate.responses.map((response) => response.id)));

  const usedCandidates = new Set<number>();
  const rows: EvaluationRow[] = reference.map((row) => {
    const isoDate = isoDateOf(row);
    const expectedCategory = expectedCategoryOf(row.category);
    const messages = parsed.messages.filter((message) =>
      message.kind === "chat" && message.dateString === isoDate && message.time === row.time
      && message.text.trim().length > 0
      && senderMatches(row.teacher, message.sender));
    const available = messages.length > 0;
    const candidate = findAfterCandidate(candidates, row, isoDate);
    const before = findBeforeCandidate(beforeRows, row, isoDate);
    if (candidate) usedCandidates.add(candidate.position);
    const referenceSuggestsResolution = RESOLUTION_HINT.test(row.context);
    const referenceSuggestsFuture = FUTURE_HINT.test(row.context);
    const origin = candidate?.origin ?? null;
    const flags: string[] = [];
    if (!available && !candidate) flags.push("sin_texto_en_txt");
    if (available && !candidate) flags.push("omitida");
    if (before && !candidate) flags.push("perdida_respeto_antes");
    if (!before && candidate) flags.push("recuperada_respeto_antes");
    if (before && candidate && before.category !== candidate.category) flags.push("categoria_cambiada");
    if (before && candidate && before.origin !== candidate.origin) flags.push("origen_cambiado");
    if (candidate && expectedCategory && candidate.category !== expectedCategory) flags.push("categoria_distinta");
    if (!candidate && expectedCategory) flags.push("sin_candidato");
    if (referenceSuggestsResolution && candidate && origin !== "SOLUCION_REAL") flags.push("solucion_real_no_detectada");
    if (referenceSuggestsResolution && origin === "PLANTILLA_GENERICA") flags.push("plantilla_innecesaria");
    if (referenceSuggestsResolution && origin === "REVISION_MANUAL") flags.push("revision_injustificada");
    if (referenceSuggestsFuture && origin === "SOLUCION_REAL") flags.push("futuro_tomado_como_solucion");
    return {
      ...row,
      isoDate,
      expectedCategory,
      expectedDisplay: expectedCategory ? displayCategory(expectedCategory) : null,
      messageAvailableInTxt: available || Boolean(candidate),
      before,
      candidate,
      matchedCategory: candidate ? Boolean(expectedCategory && candidate.category === expectedCategory) : null,
      referenceSuggestsResolution,
      referenceSuggestsFuture,
      realSolution: origin === "SOLUCION_REAL",
      templateUsed: origin === "PLANTILLA_GENERICA",
      manualReview: origin === "REVISION_MANUAL",
      flags,
    };
  });

  const withText = rows.filter((row) => row.messageAvailableInTxt);
  const matched = rows.filter((row) => row.candidate);
  const comparable = matched.filter((row) => row.expectedCategory);
  const noText = rows.filter((row) => !row.messageAvailableInTxt);
  const unmapped = rows.filter((row) => !row.expectedCategory);
  const withCandidatesNotUsed = candidates.filter((candidate) => !usedCandidates.has(candidate.position));

  const countFlag = (flag: string) => rows.filter((row) => row.flags.includes(flag)).length;
  const byOrigin = new Map<string, number>();
  for (const candidate of candidates) {
    const origin = candidate.contextOrigin ?? "DESCONOCIDO";
    byOrigin.set(origin, (byOrigin.get(origin) ?? 0) + 1);
  }

  const excludedReasons = new Map<string, { status: string; reason: string; count: number; senders: string[]; examples: string[] }>();
  const pendingSenders = new Map<string, { sender: string; count: number; examples: string[] }>();
  parsed.messages.forEach((message, index) => {
    const role = identities[index].role;
    const reason = reasonFor(role, message.text);
    if (!reason) return;
    const key = `${reason.status}\u0000${reason.reason}`;
    const entry = excludedReasons.get(key) ?? { ...reason, count: 0, senders: [], examples: [] };
    entry.count += 1;
    if (!entry.senders.includes(message.sender)) entry.senders.push(message.sender);
    if (entry.examples.length < 3) entry.examples.push(message.text.replace(/\s+/g, " ").slice(0, 160));
    excludedReasons.set(key, entry);
    if (reason.status === "pendiente_identificacion") {
      const pending = pendingSenders.get(message.sender) ?? { sender: message.sender, count: 0, examples: [] };
      pending.count += 1;
      if (pending.examples.length < 3) pending.examples.push(message.text.replace(/\s+/g, " ").slice(0, 160));
      pendingSenders.set(message.sender, pending);
    }
  });

  const afterSummary = {
    referenceRows: reference.length,
    parsedMessages: parsed.messages.length,
    candidates: candidates.length,
    rowsWithTextInTxt: withText.length,
    rowsWithoutTextInTxt: noText.length,
    matchedRows: matched.length,
    coverageOnRowsWithText: withText.length ? Number((matched.length / withText.length).toFixed(4)) : 0,
    coverageOnReference: Number((matched.length / reference.length).toFixed(4)),
    categoryComparable: comparable.length,
    categoryMatches: comparable.filter((row) => row.matchedCategory).length,
    categoryAccuracy: comparable.length
      ? Number((comparable.filter((row) => row.matchedCategory).length / comparable.length).toFixed(4))
      : 0,
    categoryMismatches: comparable.filter((row) => !row.matchedCategory).length,
    omittedWithText: countFlag("omitida"),
    rowsWithoutCandidate: countFlag("sin_candidato"),
    realSolutionsDetected: candidates.filter((candidate) => candidate.contextOrigin === "SOLUCION_REAL").length,
    realContextsDetected: candidates.filter((candidate) => candidate.contextOrigin === "CONTEXTO_REAL").length,
    realSolutionsPerReference: rows.filter((row) => row.realSolution).length,
    templatesUsed: candidates.filter((candidate) => candidate.contextOrigin === "PLANTILLA_GENERICA").length,
    manualReviews: candidates.filter((candidate) => candidate.contextOrigin === "REVISION_MANUAL").length,
    referenceResolutionHints: rows.filter((row) => row.referenceSuggestsResolution).length,
    realSolutionNotDetected: countFlag("solucion_real_no_detectada"),
    unnecessaryTemplates: countFlag("plantilla_innecesaria"),
    unjustifiedReviews: countFlag("revision_injustificada"),
    futureTakenAsSolution: countFlag("futuro_tomado_como_solucion"),
    unmappedReferenceCategories: unmapped.map((row) => row.category),
    byOrigin: Object.fromEntries([...byOrigin].sort((a, b) => b[1] - a[1])),
    candidatesNotReferenced: withCandidatesNotUsed.map((candidate) => ({
      position: candidate.position,
      date: candidate.date,
      time: candidate.time,
      sender: candidate.requesterName,
      category: candidate.displayCategoryLabel ?? candidate.categoryLabel,
      origin: candidate.contextOrigin ?? "DESCONOCIDO",
      message: candidate.originalMessage,
    })),
    pendingIdentificationSenders: pendingSenders.size,
    pendingIdentificationMessages: [...pendingSenders.values()].reduce((sum, item) => sum + item.count, 0),
    identifiedTeacherMessages: identities.filter((identity) => identity.role === "docente").length,
    identifiedTeacherSenders: new Set(parsed.messages.filter((message, index) => identities[index].role === "docente").map((message) => message.sender)).size,
    tiResponsesDetected: tiMessages.length,
    responsesLinkedAutomatically: linkedResponseIds.size,
    responsesUnassociated: tiMessages.filter((message) => !linkedResponseIds.has(message.id)).length,
  };

  const comparison = beforeSummary ? {
    before: {
      candidates: beforeSummary.candidates,
      matchedRows: beforeSummary.matchedRows,
      categoryMatches: beforeSummary.categoryMatches,
      realSolutionsDetected: beforeSummary.realSolutionsDetected,
      realContextsDetected: beforeSummary.realContextsDetected ?? 0,
      templatesUsed: beforeSummary.templatesUsed,
      manualReviews: beforeSummary.manualReviews,
    },
    after: {
      candidates: afterSummary.candidates,
      matchedRows: afterSummary.matchedRows,
      categoryMatches: afterSummary.categoryMatches,
      realSolutionsDetected: afterSummary.realSolutionsDetected,
      realContextsDetected: afterSummary.realContextsDetected,
      templatesUsed: afterSummary.templatesUsed,
      manualReviews: afterSummary.manualReviews,
    },
    deltas: {
      candidates: afterSummary.candidates - (beforeSummary.candidates ?? 0),
      matchedRows: afterSummary.matchedRows - (beforeSummary.matchedRows ?? 0),
      categoryMatches: afterSummary.categoryMatches - (beforeSummary.categoryMatches ?? 0),
      realSolutionsDetected: afterSummary.realSolutionsDetected - (beforeSummary.realSolutionsDetected ?? 0),
    },
    rowsLost: countFlag("perdida_respeto_antes"),
    rowsGained: countFlag("recuperada_respeto_antes"),
    rowsWithCategoryChanged: countFlag("categoria_cambiada"),
    rowsWithOriginChanged: countFlag("origen_cambiado"),
  } : null;

  const report = {
    generatedAt: new Date().toISOString(),
    source: "noviembre.txt + reports/excel-noviembre-reference.csv",
    classifierVersion: CLASSIFIER_VERSION,
    dictionaryVersion: dictionary.version,
    templatesVersion: templates.version,
    contextWindowMinutes: CONTEXT_WINDOW_MINUTES,
    genericSupportDisplay: GENERIC_SUPPORT_DISPLAY,
    note: "Evaluación de sólo lectura: sin escrituras en Neon ni cambios en registros históricos.",
    beforeSummary,
    afterSummary,
    comparison,
    excludedByReason: [...excludedReasons.values()].sort((a, b) => b.count - a.count),
    pendingIdentification: [...pendingSenders.values()].sort((a, b) => b.count - a.count),
    rows,
  };

  mkdirSync(reportsDir, { recursive: true });
  const output = resolve(reportsDir, "noviembre-correccion.json");
  writeFileSync(output, `${JSON.stringify(report, null, 2)}\n`, "utf8");

  console.log(`Noviembre: ${reference.length} filas de referencia · ${parsed.messages.length} mensajes del TXT`);
  console.log(`Antes: ${beforeSummary?.candidates ?? "n/d"} candidatos · Después: ${afterSummary.candidates} candidatos`);
  console.log(`Con texto en TXT: ${withText.length} · sin texto: ${noText.length} · coincidencias: ${matched.length}`);
  console.log(`Categoría: ${afterSummary.categoryMatches}/${afterSummary.categoryComparable} (${(afterSummary.categoryAccuracy * 100).toFixed(1)}%)`);
  console.log(`Origen: REAL ${afterSummary.realSolutionsDetected} · GENERADA ${afterSummary.templatesUsed} · REVISIÓN ${afterSummary.manualReviews}`);
  console.log(`Contextos reales: ${afterSummary.realContextsDetected}`);
  console.log(`Docentes identificados: ${afterSummary.identifiedTeacherMessages} mensajes · ${afterSummary.identifiedTeacherSenders} remitentes únicos`);
  console.log(`Respuestas TI: ${afterSummary.tiResponsesDetected} detectadas · ${afterSummary.responsesLinkedAutomatically} vinculadas · ${afterSummary.responsesUnassociated} sin asociar`);
  console.log(`Pendientes de identificación: ${afterSummary.pendingIdentificationSenders} remitentes · ${afterSummary.pendingIdentificationMessages} mensajes`);
  console.log(`Detalle: ${output}`);
}

main();
