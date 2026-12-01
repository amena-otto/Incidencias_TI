import type { Msg } from "../../importer/whatsapp.js";
import { marcacionDirection, selectTemplate } from "./template-seed.js";
import type {
  Contextualization, ConversationAnalysis, DetectionResult, MessageLink, TemplateCatalog,
} from "./types.js";

function clean(text: string, max = 240): string {
  return text.replace(/\s+/g, " ").trim().slice(0, max);
}

type Stamped = { date: string | Date; time: string; dateString?: string };

function dateOf(item: Stamped): string {
  if (item.dateString) return item.dateString;
  return typeof item.date === "string" ? item.date : item.date.toISOString().slice(0, 10);
}

function validDate(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`));
}

function validTime(value: string): boolean {
  const match = /^(\d{2}):(\d{2})$/.exec(value);
  return Boolean(match && Number(match[1]) <= 23 && Number(match[2]) <= 59);
}

function evidenceOf(report: Msg, links: MessageLink[]): Contextualization["evidence"] {
  return [
    { messageId: report.id, position: report.position, date: report.dateString, time: report.time },
    ...links.map((link) => ({ messageId: link.messageId, position: link.position, date: link.date, time: link.time })),
  ];
}

/**
 * Prioridad: solución real → plantilla del catálogo → revisión manual.
 * Una plantilla jamás se considera prueba de resolución.
 */
export function contextualize(
  report: Msg,
  analysis: ConversationAnalysis,
  detection: DetectionResult,
  catalog: TemplateCatalog,
): Contextualization {
  const facts = [`Reporte de ${report.sender} (${report.dateString} ${report.time}): «${clean(report.text, 180)}».`];
  const verifiedDates = [report, ...analysis.links].every((item) => validDate(dateOf(item)) && validTime(item.time));
  const ordered = verifiedDates && analysis.links.every((link) =>
    Date.parse(`${link.date}T${link.time}:00Z`) >= Date.parse(`${report.dateString}T${report.time}:00Z`));

  if (detection.ambiguous) {
    return {
      text: "Pendiente de revisión manual.",
      origin: "REVISION_MANUAL",
      templateKey: null,
      resolved: false,
      facts,
      inferences: ["Las palabras clave apuntan a categorías contradictorias; un humano debe decidir."],
      evidence: evidenceOf(report, []),
      verifiedDates: verifiedDates && ordered,
      explanation: detection.explanation,
    };
  }

  if (analysis.solution) {
    const solution = analysis.solution;
    facts.push(`Solución de ${solution.sender} (${solution.date} ${solution.time}): «${clean(solution.text, 180)}».`);
    return {
      text: solution.text.replace(/\s+/g, " ").trim(),
      origin: "SOLUCION_REAL",
      templateKey: null,
      resolved: true,
      facts,
      inferences: ["El texto se copió de la respuesta de WhatsApp dentro de la ventana de 10 minutos."],
      evidence: evidenceOf(report, [solution]),
      verifiedDates: verifiedDates && ordered,
      explanation: `Solución real detectada. ${analysis.explanation}`,
    };
  }

  // Una acción técnica concreta (reconectar, reinstalar, configurar…) es contexto
  // real, aunque no afirme resolución: se registra como SOLUCION_REAL sin acreditar
  // que el incidente quedó resuelto.
  if (analysis.technicalAction) {
    const action = analysis.technicalAction;
    facts.push(`Acción técnica de ${action.sender} (${action.date} ${action.time}): «${clean(action.text, 180)}».`);
    return {
      text: action.text.replace(/\s+/g, " ").trim(),
      origin: "SOLUCION_REAL",
      templateKey: null,
      resolved: false,
      facts,
      inferences: ["Se registró una acción técnica concreta, pero no una solución explícita."],
      evidence: evidenceOf(report, [action]),
      verifiedDates: verifiedDates && ordered,
      explanation: `Acción técnica concreta detectada. ${analysis.explanation}`,
    };
  }

  const template = selectTemplate(catalog, detection.categoryLabel, marcacionDirection(report.text));
  // Una plantilla sin texto, o inexistente, no aporta contextualización: revisión.
  if (!template || !template.text.trim()) {
    return {
      text: "Pendiente de revisión manual.",
      origin: "REVISION_MANUAL",
      templateKey: null,
      resolved: false,
      facts,
      inferences: ["No hay solución real ni una plantilla activa con texto para la categoría."],
      evidence: evidenceOf(report, []),
      verifiedDates: verifiedDates && ordered,
      explanation: "Sin solución real ni plantilla configurable aplicable; requiere revisión humana.",
    };
  }

  return {
    text: template.text,
    origin: "PLANTILLA_GENERICA",
    templateKey: template.key,
    resolved: false,
    facts,
    inferences: [
      "Texto genérico del catálogo: no constituye evidencia de que el incidente haya sido resuelto.",
      "No se encontró una solución explícita en los 10 minutos posteriores.",
    ],
    evidence: evidenceOf(report, []),
    verifiedDates: verifiedDates && ordered,
    explanation: `Plantilla «${template.key}» del catálogo ${catalog.version}. ${analysis.explanation}`,
  };
}
