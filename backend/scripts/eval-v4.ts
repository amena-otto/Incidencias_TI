import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { classifyMessage } from "../src/classifier/rules.js";
import { correlate } from "../src/classifier/context.js";
import { detectRole } from "../src/classifier/message-kind.js";
import { analyzeConversation } from "../src/classifier/v4/conversation.js";
import { contextualize } from "../src/classifier/v4/contextualizer.js";
import { EVAL_CASES } from "../src/classifier/v4/evaluation-dataset.js";
import { detect } from "../src/classifier/v4/detector.js";
import { seedDictionary } from "../src/classifier/v4/dictionary.js";
import { seedTemplates } from "../src/classifier/v4/template-seed.js";
import { normalizeForAnalysis } from "../src/classifier/v4/normalize.js";
import { analyzeScope, DEFAULT_TI_SCOPE } from "../src/classifier/v4/scope.js";
import { CLASSIFIER_VERSION, CONTEXT_WINDOW_MINUTES } from "../src/classifier/v4/types.js";
import { parseConversation } from "../src/importer/whatsapp.js";

const dictionary = seedDictionary();
const catalog = seedTemplates();
const staffNames = new Set(["TI Soporte"].map((name) => normalizeForAnalysis(name).tokens.join(" ")));
const windowMinutes = CONTEXT_WINDOW_MINUTES;

type Metrics = { precision: number; recall: number; f1: number; tp: number; fp: number; fn: number };

function score(predictions: Array<{ expected: string | null; actual: string | null }>): Metrics {
  const tp = predictions.filter((row) => row.expected !== null && row.actual === row.expected).length;
  const fp = predictions.filter((row) => row.actual !== null && row.actual !== row.expected).length;
  const fn = predictions.filter((row) => row.expected !== null && row.actual !== row.expected).length;
  const precision = tp + fp ? tp / (tp + fp) : 0;
  const recall = tp + fn ? tp / (tp + fn) : 0;
  return {
    precision: Number(precision.toFixed(4)), recall: Number(recall.toFixed(4)),
    f1: Number((precision + recall ? 2 * precision * recall / (precision + recall) : 0).toFixed(4)),
    tp, fp, fn,
  };
}

const classifications: Array<{ expected: string | null; actual: string | null }> = [];
const v3Classifications: Array<{ expected: string | null; actual: string | null }> = [];
const associations: Array<{ expected: string | null; actual: string | null }> = [];
const v3Associations: Array<{ expected: string | null; actual: string | null }> = [];
const fidelity: Array<{ expected: string | null; actual: string | null }> = [];
const origins: Array<{ expected: string | null; actual: string | null }> = [];
const details: Array<Record<string, unknown>> = [];

for (const testCase of EVAL_CASES) {
  const parsed = parseConversation(testCase.lines.join("\n"));
  const report = parsed.messages[0];
  const detection = detect(report.text, dictionary);
  // Una categoría contradictoria no se asigna automáticamente.
  const actualCategory = detection && !detection.ambiguous ? detection.categoryLabel : null;
  const v3 = classifyMessage(report, staffNames);
  const conversation = analyzeConversation(parsed.messages, 0, {
    staffNames, tiStaffNames: staffNames, windowMinutes,
  });
  const scope = detection ? analyzeScope(detection, { config: DEFAULT_TI_SCOPE, tiAttendance: conversation.tiAttendance }) : null;
  const contextualization = detection ? contextualize(report, conversation, detection, catalog) : null;
  const text = contextualization?.text ?? "";

  classifications.push({ expected: testCase.expectedCategory, actual: actualCategory });
  v3Classifications.push({ expected: testCase.expectedCategory, actual: v3?.categoryLabel ?? null });
  if (testCase.expectedStatus) {
    const v4Status = contextualization?.resolved ? "resuelto" : conversation.suggestedStatus;
    associations.push({ expected: testCase.expectedStatus, actual: v4Status });
    const v3Correlation = correlate(parsed.messages, 0, v3?.categoryLabel ?? "", {
      staffNames, tiStaffNames: staffNames, windowMinutes,
    });
    v3Associations.push({ expected: testCase.expectedStatus, actual: v3Correlation.suggestedStatus });
  }
  if (testCase.fidelity || testCase.forbidden) {
    const ok = (testCase.fidelity ?? []).every((term) => text.toLowerCase().includes(term.toLowerCase()))
      && (testCase.forbidden ?? []).every((term) => !text.toLowerCase().includes(term.toLowerCase()));
    fidelity.push({ expected: "fiel", actual: ok ? "fiel" : "infiel" });
  }
  if (testCase.expectedOrigin && contextualization) {
    origins.push({ expected: testCase.expectedOrigin, actual: contextualization.origin });
  }

  details.push({
    id: testCase.id, month: testCase.month, note: testCase.note,
    expected: testCase.expectedCategory, v4: actualCategory, v3: v3?.categoryLabel ?? null,
    v4Score: detection?.score ?? 0, confidence: detection?.confidence ?? null,
    ambiguous: detection?.ambiguous ?? false,
    alternatives: detection?.alternatives.map((entry) => `${entry.category}:${entry.score}`) ?? [],
    scope: scope?.status ?? null,
    status: contextualization?.resolved ? "resuelto" : conversation.suggestedStatus,
    expectedStatus: testCase.expectedStatus ?? null,
    origin: contextualization?.origin ?? null,
    templateKey: contextualization?.templateKey ?? null,
    links: conversation.links.length,
    contextualization: text,
  });
}

function writeJson(path: string, content: unknown): string {
  const output = resolve(process.cwd(), path);
  mkdirSync(resolve(process.cwd(), "reports"), { recursive: true });
  writeFileSync(output, `${JSON.stringify(content, null, 2)}\n`, "utf8");
  return output;
}

const report = {
  generatedAt: new Date().toISOString(),
  classifierVersion: CLASSIFIER_VERSION,
  dictionaryVersion: dictionary.version,
  templatesVersion: catalog.version,
  dataset: "enero–diciembre sintético, sin frases de noviembre",
  cases: EVAL_CASES.length,
  classificationV4: score(classifications),
  classificationV3: score(v3Classifications),
  associationV4: score(associations),
  associationV3: score(v3Associations),
  contextualizationFidelity: score(fidelity),
  contextOriginAccuracy: score(origins),
  details,
};
const reportPath = writeJson("reports/v4-eval.json", report);

console.log(`Evaluación V4 (${report.cases} casos)`);
console.log(`Clasificación V4: P=${report.classificationV4.precision} R=${report.classificationV4.recall} F1=${report.classificationV4.f1}`);
console.log(`Clasificación V3: P=${report.classificationV3.precision} R=${report.classificationV3.recall} F1=${report.classificationV3.f1}`);
console.log(`Asociación V4: ${report.associationV4.precision} · Asociación V3: ${report.associationV3.precision}`);
console.log(`Fidelidad: ${report.contextualizationFidelity.precision} · Origen: ${report.contextOriginAccuracy.precision}`);
console.log(`Detalle: ${reportPath}`);

/** Evaluación del archivo real sin escrituras en Neon: sólo lee TXT y escribe un informe local. */
const args = process.argv.slice(2).filter((value) => !value.startsWith("--"));
if (args.length > 0 || process.argv.includes("--noviembre")) {
  const source = resolve(process.cwd(), args[0] ?? resolve(process.cwd(), "..", "noviembre.txt"));
  const parsed = parseConversation(readFileSync(source, "utf8"));
  const reports: Array<Record<string, unknown>> = [];
  const summary = {
    totalMessages: parsed.messages.length,
    detectedFormat: parsed.detectedFormat,
    invalidDates: parsed.invalidDates,
    v4: { detected: 0, selected: 0, ambiguous: 0, discarded: 0, byCategory: {} as Record<string, number>, byOrigin: {} as Record<string, number>, resolved: 0 },
    v3: { detected: 0, selected: 0, byCategory: {} as Record<string, number> },
  };

  for (let index = 0; index < parsed.messages.length; index += 1) {
    const message = parsed.messages[index];
    if (message.kind !== "chat" || detectRole(message, staffNames) !== "reporte") continue;
    const detection = detect(message.text, dictionary);
    if (!detection) {
      summary.v4.discarded += 1;
      continue;
    }
    conversationSummary(message, index);
  }

  function conversationSummary(message: (typeof parsed.messages)[number], index: number): void {
    const detection = detect(message.text, dictionary)!;
    const conversation = analyzeConversation(parsed.messages, index, { staffNames, tiStaffNames: staffNames, windowMinutes });
    const scope = analyzeScope(detection, { config: DEFAULT_TI_SCOPE, tiAttendance: conversation.tiAttendance });
    const contextualization = contextualize(message, conversation, detection, catalog);
    const v3 = classifyMessage(message, staffNames);
    const category = detection.ambiguous ? null : detection.categoryLabel;

    summary.v4.detected += 1;
    summary.v4.ambiguous += detection.ambiguous ? 1 : 0;
    summary.v4.resolved += contextualization.resolved ? 1 : 0;
    if (category) {
      summary.v4.byCategory[category] = (summary.v4.byCategory[category] ?? 0) + 1;
      if (scope.status === "ti_detectada" && !detection.ambiguous && !detection.generic && detection.confidence !== "baja") {
        summary.v4.selected += 1;
      }
    }
    summary.v4.byOrigin[contextualization.origin] = (summary.v4.byOrigin[contextualization.origin] ?? 0) + 1;
    if (v3) {
      summary.v3.detected += 1;
      summary.v3.byCategory[v3.categoryLabel] = (summary.v3.byCategory[v3.categoryLabel] ?? 0) + 1;
      if (v3.selected) summary.v3.selected += 1;
    }

    reports.push({
      position: message.position, date: message.dateString, time: message.time, sender: message.sender,
      originalMessage: message.text, v4Category: category, v4Confidence: detection.confidence,
      ambiguous: detection.ambiguous, v4Scope: scope.status, v4Status: contextualization.resolved ? "resuelto" : conversation.suggestedStatus,
      contextOrigin: contextualization.origin, templateKey: contextualization.templateKey,
      contextualization: contextualization.text, links: conversation.links.length,
      v3Category: v3?.categoryLabel ?? null, v3Selected: v3?.selected ?? false,
    });
  }

  const novemberReport = {
    generatedAt: new Date().toISOString(),
    source: source.replace(process.cwd(), "."),
    classifierVersion: CLASSIFIER_VERSION,
    dictionaryVersion: dictionary.version,
    templatesVersion: catalog.version,
    contextWindowMinutes: windowMinutes,
    note: "Sólo lectura del TXT; sin escrituras en Neon ni cambios en datos históricos.",
    summary,
    details: reports,
  };
  const novemberPathOut = writeJson("reports/noviembre-eval.json", novemberReport);
  console.log(`Noviembre: ${summary.totalMessages} mensajes · V4 ${summary.v4.detected} detectados (${summary.v4.selected} seleccionables, ${summary.v4.ambiguous} ambiguos) · V3 ${summary.v3.detected} detectados`);
  console.log(`Detalle noviembre: ${novemberPathOut}`);
}
