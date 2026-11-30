import type { Msg } from "../../importer/whatsapp.js";
import { isAcknowledgement, isStaffSender } from "../message-kind.js";
import { CONTEXT_WINDOW_MINUTES } from "./types.js";
import { normalizeForAnalysis } from "./normalize.js";
import type { ConversationAnalysis, ConversationStage, MessageLink } from "./types.js";

/**
 * Sólo acciones/soluciones técnicas concretas. Las confirmaciones cortas
 * («ok», «voy», «me acerco», «estoy llegando») nunca se usan como contexto.
 */
const ACK_ONLY = /^(?:ok|okey|okay|listo|ya|entendido|aceptado|de acuerdo|gracias|recepcionado|recibido|me acerco|me estoy acercando|estoy llegando|ya voy|voy|en camino|buenas?\s+(?:noches|tardes|dias))\b/i;

const SOLUTION_PATTERNS: RegExp[] = [
  /\b(?:se|ya|listo|quedo)\b.{0,60}\b(?:solucion\w*|resolv\w*|regulariz\w*|reinic\w*|camb\w*|configur\w*|ajust\w*|restablec\w*|habilit\w*|repar\w*|conect\w*|funcion\w*|marc\w*|correg\w*|arregl\w*)\b/i,
  /\b(?:ya\s+(?:lo\s+)?solucion\w*|ya\s+(?:queda|conecta|funciona|proyecta|listo)|se\s+(?:soluciono|resolvio|regularizo|cambio|configuro|restablecio|habilito|ajusto|quedo|arreglo|marco))\b/i,
  /\b(?:cambio de red|cambio el hdmi|configuro la pantalla)\b/i,
];

const ACTION_PATTERNS: RegExp[] = [
  /\b(?:se\s+(?:reviso|verifico|corrigio|abrio|desconecto|reconecto)|reconecte|reconfigure)\b/i,
];

export type ConversationOptions = {
  staffNames: ReadonlySet<string>;
  tiStaffNames: ReadonlySet<string>;
  windowMinutes: number;
  topicTerms?: readonly string[];
};

function kindOf(text: string): "solucion" | "accion" | null {
  const canonical = normalizeForAnalysis(text).canonical;
  if (!canonical) return null;
  if (SOLUTION_PATTERNS.some((pattern) => pattern.test(canonical))) return "solucion";
  if (ACK_ONLY.test(canonical) || isAcknowledgement(text)) return null;
  if (ACTION_PATTERNS.some((pattern) => pattern.test(canonical))) return "accion";
  return null;
}

function toLink(message: Msg, stage: ConversationStage, options: ConversationOptions): MessageLink {
  const staff = isStaffSender(message.sender, options.staffNames);
  return {
    messageId: message.id,
    position: message.position,
    sender: message.sender,
    text: message.text,
    date: message.dateString,
    time: message.time,
    stage,
    score: stage === "confirmacion_solucion" ? 3 : 2,
    uncertain: false,
    isStaff: staff,
    isTiStaff: staff && options.tiStaffNames.has(normalizeForAnalysis(message.sender).tokens.join(" ")),
    evidence: [`Respuesta técnica concreta dentro de ${CONTEXT_WINDOW_MINUTES} minutos: «${message.text.replace(/\s+/g, " ").slice(0, 160)}».`],
    topicEvidence: true,
    locationEvidence: false,
    authorEvidence: true,
  };
}

/**
 * Correlación deliberadamente simple: sólo mensajes posteriores dentro de la
 * ventana fija de 10 minutos que describan una solución o acción técnica.
 */
export function analyzeConversation(
  messages: readonly Msg[],
  reportIndex: number,
  options: ConversationOptions,
): ConversationAnalysis {
  const report = messages[reportIndex];
  const limit = Math.min(options.windowMinutes || CONTEXT_WINDOW_MINUTES, CONTEXT_WINDOW_MINUTES);
  const links: MessageLink[] = [];
  const reportTime = report.date.getTime();

  for (let index = reportIndex + 1; index < messages.length; index += 1) {
    const candidate = messages[index];
    if (candidate.kind !== "chat") continue;
    const elapsedMinutes = (candidate.date.getTime() - reportTime) / 60_000;
    if (Number.isFinite(elapsedMinutes) && elapsedMinutes > limit) break;
    if (elapsedMinutes < 0) continue;
    const kind = kindOf(candidate.text);
    if (!kind) continue;
    const author = isStaffSender(candidate.sender, options.staffNames) || candidate.sender === report.sender;
    if (!author) continue;
    links.push(toLink(candidate, kind === "solucion" ? "confirmacion_solucion" : "accion_tecnica", options));
  }

  const solution = links.find((link) => link.stage === "confirmacion_solucion") ?? null;
  const technicalAction = links.find((link) => link.stage === "accion_tecnica") ?? null;
  const tiLinks = links.filter((link) => link.isTiStaff);
  const suggestedStatus = solution ? "resuelto" : technicalAction ? "en_atencion" : "pendiente";
  const explanation = links.length
    ? `${links.length} respuesta(s) técnica(s) concreta(s) dentro de ${limit} minutos; ${solution ? "hay solución explícita" : "no hay solución explícita"}.`
    : `Sin respuestas técnicas concretas dentro de ${limit} minutos; respuestas como «ok» o «me acerco» se descartan.`;

  return {
    reportId: report.id,
    reportPosition: report.position,
    links,
    requestLocation: null,
    displacement: null,
    technicalAction,
    followUp: null,
    attendance: tiLinks[0] ?? null,
    solution,
    previousContext: [],
    suggestedStatus,
    uncertain: false,
    tiAttendance: tiLinks.length > 0,
    tiAttendanceReason: tiLinks.length ? `Respuesta de personal TI: ${tiLinks[0].text.replace(/\s+/g, " ").slice(0, 160)}` : "",
    explanation,
  };
}
