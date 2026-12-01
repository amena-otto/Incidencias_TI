import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { classifyWithCatalog } from "../src/classifier/v4/pipeline.js";
import { seedDictionary } from "../src/classifier/v4/dictionary.js";
import { seedTemplates } from "../src/classifier/v4/template-seed.js";
import { CLASSIFIER_VERSION, CONTEXT_WINDOW_MINUTES } from "../src/classifier/v4/types.js";
import { normalize } from "../src/lib/text.js";
import { parseConversation } from "../src/importer/whatsapp.js";
import type { Candidate } from "../src/classifier/rules.js";

/**
 * Evaluación de noviembre contra el Excel institucional (60 filas).
 *
 * Sólo lee `noviembre.txt` y el CSV de referencia y escribe un informe local.
 * No abre conexiones a Neon ni modifica datos históricos: el clasificador se
 * ejecuta con el diccionario y las plantillas semilla en memoria.
 */

type ReferenceRow = {
  date: string;
  time: string;
  teacher: string;
  message: string;
  category: string;
  context: string;
};

type EvaluationRow = ReferenceRow & {
  isoDate: string;
  expectedCategory: string | null;
  expectedDisplay: string | null;
  messageAvailableInTxt: boolean;
  candidate: {
    position: number;
    date: string;
    time: string;
    sender: string;
    category: string;
    confidence: string;
    scope: string;
    origin: string;
    status: string;
    fragments: number;
    ambiguous: boolean;
  } | null;
  matchedCategory: boolean | null;
  referenceSuggestsResolution: boolean;
  referenceSuggestsFuture: boolean;
  realSolution: boolean;
  templateUsed: boolean;
  manualReview: boolean;
  flags: string[];
};

const CATEGORY_MAP: Record<string, string> = {  "red e internet": "TI · Redes e Internet",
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

function displayCategory(value: string): string {
  const parts = value.split("·");
  return (parts.length > 1 ? parts.slice(1).join("·") : value).trim();
}

const RESOLUTION_HINT = /\b(?:se\s+(?:resolvi|solucion|confirm|revis|regulari|reconect|reinici|configur|verific|cambi|instal|actualiz|agreg|subi|levant|encontr)|regularizaci[oó]n|se\s+le\s+(?:marc|registr|regulari)|ya\s+(?:qued|funciona|conecta)|se\s+encontr[oó]|se\s+llev[oó])/i;
const FUTURE_HINT = /\b(?:se\s+(?:regularizara|marcara|revisara|solucionara|coordinara|procedera|atendera|programara)|en\s+el\s+transcurso|queda\s+pendiente|se\s+va\s+a|vamos\s+a|voy\s+a)\b/i;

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

function main(): void {
  const root = resolve(process.cwd(), "..");
  const sourcePath = resolve(root, "noviembre.txt");
  const referencePath = resolve(process.cwd(), "reports", "excel-noviembre-reference.csv");
  const parsed = parseConversation(readFileSync(sourcePath, "utf8"));
  const reference = readReference(referencePath);
  const dictionary = seedDictionary();
  const templates = seedTemplates();

  const staffNames = new Set([
    "OTTO TONSMANN", "+51 923 977 337", "+51 977 278 918",
    "Abel Sistemas", "Roger Mori Curwen",
  ].map((name) => normalize(name)));

  // Sin base de datos: diccionario y plantillas semilla en memoria.
  const candidatesPromise = Promise.resolve(classifyWithCatalog(parsed.messages, {
    dictionary,
    templates,
    staffNames,
    tiStaffNames: staffNames,
    windowMinutes: CONTEXT_WINDOW_MINUTES,
  }));

  void candidatesPromise.then((candidates) => {
    const usedCandidates = new Set<number>();
    const rows: EvaluationRow[] = reference.map((row) => {
      const [day, month, year] = row.date.split("/");
      const isoDate = `${year}-${month}-${day}`;
      const expectedCategory = expectedCategoryOf(row.category);
      const messages = parsed.messages.filter((message) =>
        message.kind === "chat" && message.dateString === isoDate && message.time === row.time
        && message.text.trim().length > 0
        && senderMatches(row.teacher, message.sender));
      const available = messages.length > 0;
      const candidate = findCandidate(candidates, row, isoDate);
      if (candidate) usedCandidates.add(candidate.position);
      const referenceSuggestsResolution = RESOLUTION_HINT.test(row.context);
      const referenceSuggestsFuture = FUTURE_HINT.test(row.context);
      const origin = candidate?.contextOrigin ?? null;
      const flags: string[] = [];
      if (!available && !candidate) flags.push("sin_texto_en_txt");
      if (available && !candidate) flags.push("omitida");
      if (candidate && expectedCategory && candidate.categoryLabel !== expectedCategory) flags.push("categoria_distinta");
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
        candidate: candidate ? {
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
            sender: response.sender,
            time: response.time,
            role: response.role,
            text: response.text,
          })) ?? [],
          ambiguous: candidate.ambiguous,
        } : null,
        matchedCategory: candidate ? Boolean(expectedCategory && candidate.categoryLabel === expectedCategory) : null,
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

    const summary = {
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
        category: candidate.categoryLabel,
        origin: candidate.contextOrigin ?? "DESCONOCIDO",
        message: candidate.originalMessage,
      })),
    };

    const report = {
      generatedAt: new Date().toISOString(),
      source: "noviembre.txt + reports/excel-noviembre-reference.csv",
      classifierVersion: CLASSIFIER_VERSION,
      dictionaryVersion: dictionary.version,
      templatesVersion: templates.version,
      contextWindowMinutes: CONTEXT_WINDOW_MINUTES,
      note: "Evaluación de sólo lectura: sin escrituras en Neon ni cambios en registros históricos.",
      summary,
      rows,
    };

    const reportsDir = resolve(process.cwd(), "reports");
    mkdirSync(reportsDir, { recursive: true });
    const output = resolve(reportsDir, "noviembre-eval.json");
    writeFileSync(output, `${JSON.stringify(report, null, 2)}\n`, "utf8");

    console.log(`Noviembre: ${reference.length} filas de referencia · ${parsed.messages.length} mensajes del TXT`);
    console.log(`Con texto en TXT: ${withText.length} · sin texto: ${noText.length} · coincidencias: ${matched.length}`);
    console.log(`Categoría: ${summary.categoryMatches}/${summary.categoryComparable} (${(summary.categoryAccuracy * 100).toFixed(1)}%)`);
    console.log(`Origen: REAL ${summary.realSolutionsDetected} · GENERADA ${summary.templatesUsed} · REVISIÓN ${summary.manualReviews}`);
    console.log(`Soluciones reales no detectadas: ${summary.realSolutionNotDetected} · plantillas innecesarias: ${summary.unnecessaryTemplates} · revisiones injustificadas: ${summary.unjustifiedReviews}`);
    console.log(`Detalle: ${output}`);
  }).catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  });
}

function findCandidate(candidates: Candidate[], row: ReferenceRow, isoDate: string): Candidate | null {
  // Fragmentos agrupados: la fila del Excel puede corresponder a un fragmento
  // posterior al primero, así que se busca la fecha/hora dentro del grupo.
  return candidates.find((candidate) =>
    (candidate.date === isoDate && candidate.time === row.time && senderMatches(row.teacher, candidate.requesterName))
    || candidate.fragments?.some((fragment) =>
      fragment.date === isoDate && fragment.time === row.time && senderMatches(row.teacher, fragment.sender)))
    ?? null;
}

main();
