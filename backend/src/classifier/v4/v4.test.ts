import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Msg } from "../../importer/whatsapp.js";
import { parseChat } from "../../importer/whatsapp.js";
import { classifyV4 } from "./adapter.js";
import { analyzeConversation } from "./conversation.js";
import { contextualize } from "./contextualizer.js";
import { seedDictionary } from "./dictionary.js";
import { detect } from "./detector.js";
import { groupMessages, isClosing } from "./grouping.js";
import { normalizeForAnalysis } from "./normalize.js";
import { analyzeScope, DEFAULT_TI_SCOPE } from "./scope.js";
import { marcacionDirection, seedTemplates, selectTemplate } from "./template-seed.js";
import { templateFeedbackRepository } from "./templates.js";
import { CLASSIFIER_VERSION, CONTEXT_WINDOW_MINUTES } from "./types.js";

const dictionary = seedDictionary();
const catalog = seedTemplates();
const staff = new Set(["ti soporte"]);
const conversationOptions = { staffNames: staff, tiStaffNames: staff, windowMinutes: CONTEXT_WINDOW_MINUTES };

function messages(lines: string[]) {
  return parseChat(lines.join("\n"));
}

function manualMessage(overrides: Partial<Msg>): Msg {
  return {
    id: "msg", position: 1, date: new Date("2026-04-04T15:00:00Z"), dateString: "2026-04-04",
    time: "10:00", sender: "Profesora Ana", text: "No tengo internet en el aula", kind: "chat",
    interpretable: true, ...overrides,
  };
}

describe("Clasificador V4 · palabras clave y plantillas", () => {
  it("normaliza sin reescribir el original", () => {
    const original = "¡NO TENGO INTERNEET en el AULA 203! 📶";
    const result = normalizeForAnalysis(original);
    assert.equal(result.original, original);
    assert.match(result.canonical, /\bno tengo internet\b/);
    assert.match(result.canonical, /\baula 203\b/);
    assert.ok(result.negations.includes("no"));
    assert.ok(result.emojis.includes("📶"));
  });

  it("clasifica sólo con palabras clave del diccionario", () => {
    const result = detect("El acceso inalámbrico del salón 204 no levanta", dictionary);
    assert.ok(result);
    assert.equal(result.categoryLabel, "TI · Redes e Internet");
    assert.ok(result.score > 0);
    assert.match(result.explanation, /Palabras clave/);
    assert.ok(result.concepts.some((match) => match.matchedTerm === "inalambrico"));
  });

  it("cuenta la negación de capacidad como evidencia del problema", () => {
    const result = detect("No levanta la red del aula 401", dictionary);
    assert.ok(result);
    assert.equal(result.categoryLabel, "TI · Redes e Internet");
    assert.ok(result.concepts.some((match) => match.negated));
  });

  it("descarta mensajes sin palabras clave o sin señal de solicitud/problema", () => {
    assert.equal(detect("Buenos días a todos", dictionary), null);
    assert.equal(detect("Internet", dictionary), null);
    const ack = messages(["04/04/26 10:01 - Otro Docente: Ok"]);
    assert.equal(detect(ack[0].text, dictionary), null);
  });

  it("no marca ambigüedad cuando una categoría es consecuencia de otra", () => {
    const result = detect("No hay tinta para el equipo de impresión", dictionary);
    assert.ok(result);
    assert.equal(result.ambiguous, false);
    assert.equal(result.categoryLabel, "TI · Impresoras");
    const scope = analyzeScope(result, { config: DEFAULT_TI_SCOPE });
    assert.equal(scope.status, "ti_detectada");
  });

  it("envía a revisión dos problemas independientes de categorías distintas", () => {
    const result = detect("No hay internet en el aula y la impresora no imprime", dictionary);
    assert.ok(result);
    assert.equal(result.ambiguous, true);
    const scope = analyzeScope(result, { config: DEFAULT_TI_SCOPE });
    assert.equal(scope.status, "requiere_revision");
  });

  it("conserva la solicitud genérica como candidata válida de apoyo TI", () => {
    const result = detect("Solicito su colaboración", dictionary);
    assert.equal(result?.categoryLabel, "Otros · Solicitud de apoyo sin detalle");
    assert.equal(result?.generic, true);
    assert.equal(analyzeScope(result!, { config: DEFAULT_TI_SCOPE }).status, "ti_detectada");

    const report = manualMessage({ text: "Solicito apoyo para el aula 105 C" });
    const generic = detect(report.text, dictionary)!;
    assert.equal(generic.categoryLabel, "Otros · Solicitud de apoyo sin detalle");
    const contextualization = contextualize(report, analyzeConversation([report], 0, conversationOptions), generic, catalog);
    assert.equal(contextualization.origin, "REVISION_MANUAL");
  });

  it("aplica el perfil TI_INSTITUCIONAL sin borrar otras categorías", () => {
    const network = detect("No levanta la red del aula 401", dictionary)!;
    const networkScope = analyzeScope(network, { config: DEFAULT_TI_SCOPE });
    assert.equal(networkScope.status, "ti_detectada");
    assert.equal(networkScope.profile, "TI_INSTITUCIONAL");

    const furniture = detect("Faltan asientos para los estudiantes", dictionary)!;
    const furnitureScope = analyzeScope(furniture, { config: DEFAULT_TI_SCOPE });
    assert.equal(furnitureScope.status, "fuera_alcance");
    assert.ok(furnitureScope.nonTiTopics.includes("Operaciones · Mobiliario y materiales"));
  });

  it("acepta marcación por palabras clave y elige plantilla según dirección", () => {
    const report = manualMessage({ text: "No pude marcar mi ingreso de hoy" });
    const detection = detect(report.text, dictionary)!;
    assert.equal(detection.categoryLabel, "Asistencia · Marcación y asistencia");
    assert.equal(marcacionDirection(report.text), "entrada");
    assert.equal(analyzeScope(detection, { config: DEFAULT_TI_SCOPE }).status, "ti_detectada");
    const template = selectTemplate(catalog, detection.categoryLabel, marcacionDirection(report.text));
    assert.equal(template?.key, "marcacion_entrada");
    assert.match(template!.text, /entrada/);
  });

  it("sólo correlaciona respuestas técnicas posteriores dentro de 10 minutos", () => {
    const chat = messages([
      "04/04/26 10:00 - Profesora Ana: La impresora no suelta hojas",
      "04/04/26 10:01 - Otro Docente: Ok",
      "04/04/26 10:02 - TI Soporte: Me acerco al aula",
      "04/04/26 10:09 - TI Soporte: Se cambió el toner y ya imprime",
      "04/04/26 10:11 - TI Soporte: Se ajustó la bandeja",
    ]);
    const analysis = analyzeConversation(chat, 0, conversationOptions);
    assert.equal(analysis.links.length, 1);
    assert.equal(analysis.solution?.position, 4);
    assert.equal(analysis.suggestedStatus, "resuelto");
    assert.equal(analysis.links[0].isTiStaff, true);
  });

  it("no vincula una solución anterior ni una respuesta fuera de ventana", () => {
    const earlier = messages([
      "11/02/26 09:00 - TI Soporte: Ya quedó el proyector del aula 120",
      "11/02/26 09:05 - Profesor Miguel: El proyector del aula 120 no muestra imagen",
    ]);
    const earlierAnalysis = analyzeConversation(earlier, 1, conversationOptions);
    assert.equal(earlierAnalysis.solution, null);
    assert.equal(earlierAnalysis.suggestedStatus, "pendiente");

    const late = messages([
      "04/04/26 10:00 - Profesora Ana: La impresora no suelta hojas",
      "04/04/26 10:11 - TI Soporte: Ya quedó solucionado",
    ]);
    assert.equal(analyzeConversation(late, 0, conversationOptions).links.length, 0);
  });

  it("da prioridad a la solución real sobre la plantilla", () => {
    const chat = messages([
      "04/04/26 10:00 - Profesora Ana: La impresora no suelta hojas",
      "04/04/26 10:04 - TI Soporte: Se cambió el toner y ya imprime",
    ]);
    const detection = detect(chat[0].text, dictionary)!;
    const analysis = analyzeConversation(chat, 0, conversationOptions);
    const result = contextualize(chat[0], analysis, detection, catalog);
    assert.equal(result.origin, "SOLUCION_REAL");
    assert.equal(result.resolved, true);
    assert.equal(result.templateKey, null);
    assert.equal(result.text, chat[1].text);
    assert.equal(result.evidence.at(-1)?.position, 2);
  });

  it("usa plantilla sin afirmar resolución cuando sólo hay atención", () => {
    const chat = messages([
      "12/05/26 10:00 - Profesora Teresa: La plataforma jaguar no me abre en el aula 210",
      "12/05/26 10:04 - TI Soporte: Voy a revisar el acceso del aula 210",
    ]);
    const detection = detect(chat[0].text, dictionary)!;
    const analysis = analyzeConversation(chat, 0, conversationOptions);
    const result = contextualize(chat[0], analysis, detection, catalog);
    assert.equal(analysis.suggestedStatus, "pendiente");
    assert.equal(result.origin, "PLANTILLA_GENERICA");
    assert.equal(result.resolved, false);
    assert.equal(result.templateKey, "software");
    assert.match(result.text, /plantilla|regularizó|acceso/i);
    assert.ok(result.inferences.some((item) => /no constituye evidencia/.test(item)));
  });

  it("marca revisión manual si no hay solución ni plantilla con texto", () => {
    const report = manualMessage({ text: "Solicito apoyo para el aula 105 C" });
    const detection = detect(report.text, dictionary)!;
    const analysis = analyzeConversation([report], 0, conversationOptions);
    const result = contextualize(report, analysis, detection, catalog);
    assert.equal(result.origin, "REVISION_MANUAL");
    assert.equal(result.resolved, false);
    assert.equal(result.templateKey, null);
    assert.match(result.text, /revisión manual/i);
  });

  it("agrupa fragmentos consecutivos y corta ante un cierre", () => {
    const chat = messages([
      "04/04/26 10:00 - Profesora Ana: No tengo internet en el aula 203",
      "04/04/26 10:02 - Profesora Ana: Necesito apoyo por favor",
      "04/04/26 10:04 - Profesora Ana: Ya lo solucioné",
      "04/04/26 10:06 - Profesor Luis: La impresora no imprime",
    ]);
    const groups = groupMessages(chat, { dictionary, staffNames: staff });
    assert.equal(groups.length, 2);
    assert.equal(groups[0].fragments.length, 2);
    assert.match(groups[0].text, /internet/);
    assert.match(groups[0].text, /apoyo/);
    assert.equal(groups[1].fragments.length, 1);
    assert.equal(isClosing("Ya lo solucioné"), true);
    assert.equal(isClosing("No se solucionó el problema"), false);
    assert.equal(isClosing("Aún no funciona el internet"), false);
  });

  it("devuelve el contrato Candidate con origen y versión, sin duplicados", async () => {
    const chat = messages(["04/11/26 09:05 - Profesora Valeria: Necesito ayuda para conectarme a internet"]);
    const candidates = await classifyV4(chat, { dictionary, templates: catalog, staffNames: staff, tiStaffNames: staff });
    assert.equal(candidates.length, 1);
    assert.equal(candidates[0].categoryLabel, "TI · Redes e Internet");
    assert.equal(candidates[0].originalMessage, chat[0].text);
    assert.equal(candidates[0].contextOrigin, "PLANTILLA_GENERICA");
    assert.equal(candidates[0].contextTemplateId, "red");
    assert.match(candidates[0].explanation, new RegExp(`\\[${CLASSIFIER_VERSION}\\|`));
    assert.equal(candidates[0].selected, true);

    const duplicated = [
      manualMessage({ id: "mismo-id", position: 1, text: "No tengo internet en el aula" }),
      manualMessage({ id: "mismo-id", position: 2, text: "El wifi del salón no funciona" }),
    ];
    const rows = await classifyV4(duplicated, { dictionary, templates: catalog });
    assert.equal(rows.length, 1);
  });

  it("registra correcciones de plantilla sin mutar el catálogo", async () => {
    const before = catalog.templates.find((template) => template.key === "red")!.text;
    await templateFeedbackRepository.record({
      originalText: "No tengo internet",
      suggestedText: before,
      correctedText: "Se restableció el servicio de internet",
      category: "TI · Redes e Internet",
      contextOrigin: "PLANTILLA_GENERICA",
      reviewerName: "Revisor",
      reviewedAt: new Date().toISOString(),
      classifierVersion: CLASSIFIER_VERSION,
    });
    const entries = await templateFeedbackRepository.list(10);
    assert.equal(entries[0].correctedText, "Se restableció el servicio de internet");
    assert.equal(catalog.templates.find((template) => template.key === "red")!.text, before);
  });
});
