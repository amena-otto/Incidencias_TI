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

/**
 * Futuros, promesas y coordinaciones: describen lo que se hará, no una solución
 * ya ejecutada. Nunca acreditan resolución.
 */
const FUTURE = /\b(?:se\s+(?:regularizara|marcara|revisara|solucionara|corregira|coordinara|procedera|comunicara|informara|derivara|reportara|atendera|programara)|se\s+(?:le|me|nos|te)\s+(?:marcara|regularizara|avisara|informara|comunicara|coordinara)|se\s+estara\s+(?:revisando|coordinando|verificando|atendiendo)|se\s+esta\s+(?:revisando|coordinando|verificando|atendiendo|gestionando)|se\s+(?:verifica|revisa|coordina|atiende|gestiona)\b|se\s+tendra\s+en\s+cuenta|se\s+va\s+a|vamos\s+a|voy\s+a|van\s+a|quedara\s+(?:pendiente|en\s+revision)|en\s+breve|luego\s+se|posteriormente|mas\s+tarde|en\s+el\s+transcurso)\b/i;

const SOLUTION_PATTERNS: RegExp[] = [
  /\b(?:se|ya|listo|quedo)\b.{0,60}\b(?:solucion\w*|resolv\w*|regulariz\w*|reinic\w*|camb\w*|configur\w*|ajust\w*|restablec\w*|habilit\w*|repar\w*|conect\w*|funcion\w*|marc\w*|correg\w*|arregl\w*|agreg\w*|subi\w*|levant\w*|verific\w*|identific\w*|realiz\w*|instal\w*|actualiz\w*|revis\w*)\b/i,
  /\b(?:ya\s+(?:lo\s+|se\s+)?(?:solucion\w*|resolv\w*|arregl\w*)|ya\s+(?:queda|conecta|funciona|proyecta|listo)|ya\s+esta\s+(?:listo|solucionado|regularizado|conectado)|quedo\s+(?:listo|solucionado|regularizado|conectado|arreglado))\b/i,
  /\bse\s+(?:soluciono|resolvio|regularizo|cambio|configuro|restablecio|habilito|ajusto|arreglo|marco|registro|corrigio|reconecto|reinicio|agrego|subio|levanto|verifico|identifico|realizo|instalo|actualizo|reviso)\b/i,
  /\bse\s+le\s+(?:marco|registro|regularizo|soluciono|corrigio|habilito|restablecio|arreglo)\b/i,
  /\b(?:cambio de red|cambio el hdmi|configuro la pantalla|se cambio el (?:toner|cable|equipo|control))\b/i,
  /\b(?:(?:el\s+)?(?:link|enlace)\s+(?:si\s+)?(?:esta|figura|aparece)\s+cread\w*|se\s+(?:lo|le)\s+(?:envio|envie|enviamos|compartio|comparti|reenvio)|se\s+(?:envio|compartio|reenvio)\s+(?:el\s+)?(?:link|enlace))\b/i,
];

const ACTION_PATTERNS: RegExp[] = [
  /\b(?:se\s+(?:reviso|verifico|corrigio|abrio|desconecto|reconecto)|reconecte|reconfigure)\b/i,
];

export type ConversationOptions = {
  staffNames: ReadonlySet<string>;
  tiStaffNames: ReadonlySet<string>;
  windowMinutes: number;
  topicTerms?: readonly string[];
  /** Índice del último fragmento del reporte agrupado. */
  scanFromIndex?: number;
  /** Inicio real de la ventana: hora del primer fragmento. */
  windowStart?: Date;
};

function kindOf(text: string): "solucion" | "accion" | null {
  const canonical = normalizeForAnalysis(text).canonical;
  if (!canonical) return null;
  // Un futuro («se regularizará», «se le marcará») jamás es una solución real.
  if (FUTURE.test(canonical)) return null;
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
    isTiStaff: isStaffSender(message.sender, options.tiStaffNames),
    evidence: [`Respuesta técnica concreta dentro de ${CONTEXT_WINDOW_MINUTES} minutos: «${message.text.replace(/\s+/g, " ").slice(0, 160)}».`],
    topicEvidence: true,
    locationEvidence: false,
    authorEvidence: true,
  };
}

/**
 * Correlación deliberadamente simple: sólo mensajes posteriores dentro de la
 * ventana fija de 10 minutos que describan una solución o acción técnica.
 * En mensajes fragmentados, el escaneo parte del último fragmento pero la
 * ventana se mide desde la hora del primer fragmento.
 */
export function analyzeConversation(
  messages: readonly Msg[],
  reportIndex: number,
  options: ConversationOptions,
): ConversationAnalysis {
  const report = messages[reportIndex];
  const limit = Math.min(options.windowMinutes || CONTEXT_WINDOW_MINUTES, CONTEXT_WINDOW_MINUTES);
  const links: MessageLink[] = [];
  const windowStart = options.windowStart ?? report.date;
  const firstIndex = options.scanFromIndex !== undefined && options.scanFromIndex >= reportIndex
    ? options.scanFromIndex + 1
    : reportIndex + 1;

  for (let index = firstIndex; index < messages.length; index += 1) {
    const candidate = messages[index];
    if (candidate.kind !== "chat") continue;
    const elapsedMinutes = (candidate.date.getTime() - windowStart.getTime()) / 60_000;
    if (Number.isFinite(elapsedMinutes) && elapsedMinutes > limit) break;
    if (elapsedMinutes < 0) continue;
    const kind = kindOf(candidate.text);
    if (!kind) continue;
    // Personal de TI o el propio solicitante confirmando que ya quedó resuelto.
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
    : `Sin respuestas técnicas concretas dentro de ${limit} minutos; respuestas como «ok», «me acerco» o promesas futuras se descartan.`;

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
