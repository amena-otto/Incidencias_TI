import type { Msg } from "../../importer/whatsapp.js";
import { normalize, sharedTokens } from "../../lib/text.js";
import { detectRole, isAcknowledgement, isStaffSender } from "../message-kind.js";
import { CONTEXT_WINDOW_MINUTES } from "./types.js";
import { normalizeForAnalysis, phraseTokens } from "./normalize.js";
import { isClosing } from "./grouping.js";
import { identifySender, type SenderCatalog } from "./senders.js";
import type { ConversationAnalysis, ConversationStage, MessageLink } from "./types.js";

/**
 * Las confirmaciones cortas («ok», «voy», «me acerco», «estoy llegando»)
 * nunca se usan como contexto.
 */
const ACK_ONLY = /^(?:ok|okey|okay|listo|ya|entendido|aceptado|de acuerdo|gracias|recepcionado|recibido|me acerco|me estoy acercando|estoy llegando|ya voy|voy|en camino|buenas?\s+(?:noches|tardes|dias))\s*[.!]?$/i;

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

const CONTEXT_PATTERNS: RegExp[] = [
  /\b(?:se\s+debe\s+a|debido\s+a|por\s+(?:la|el)\s+(?:intermitencia|falla|problema|configuracion)|la\s+causa\s+es|el\s+problema\s+es|la\s+falla\s+se\s+debe)\b/i,
  /\b(?:intermitencia|inestabilidad|saturacion|corte)\b.{0,50}\b(?:wifi|wi[\s-]?fi|internet|red|conexion|senal)\b|\b(?:wifi|wi[\s-]?fi|internet|red|conexion|senal)\b.{0,50}\b(?:intermitente|inestable|saturad[ao])\b/i,
  /\b(?:reinicie|reiniciar|reinicia|reinicialo|apague|encienda|intente|pruebe|verifique|compruebe|conectese|desconecte|actualice|limpie)\b/i,
  /\b(?:se\s+(?:regularizara|marcara|revisara|solucionara|corregira|coordinara|atendera|verificara)|se\s+esta\s+(?:revisando|coordinando|verificando|atendiendo|gestionando)|se\s+va\s+a|vamos\s+a|voy\s+a)\b/i,
  /\b(?:debe|deberia|puede|podria)\s+(?:reiniciar|revisar|conectarse|intentar|verificar|actualizar|ingresar)\b/i,
];

/** Términos por categoría para comprobar correspondencia del asunto. */
const CATEGORY_TERMS: Record<string, string[]> = {
  "TI · Redes e Internet": ["internet", "wifi", "red", "conexion", "conectividad", "senal", "inalambrico"],
  "TI · Equipos audiovisuales": ["proyector", "pantalla", "televisor", "tv", "hdmi", "parlante", "audio", "control", "imagen"],
  "TI · Hardware y periféricos": ["laptop", "computadora", "pc", "cpu", "teclado", "mouse", "monitor", "equipo"],
  "TI · Software y plataformas": ["jaguar", "plataforma", "sistema", "correo", "software", "evaluacion", "acceso"],
  "TI · Impresoras": ["impresora", "imprimir", "impresion", "toner", "tinta", "hojas"],
  "Asistencia · Marcación y asistencia": ["marcacion", "asistencia", "ingreso", "salida", "marcar", "firmar"],
};

const STOPWORDS = new Set([
  "buenos", "buenas", "dias", "tardes", "noches", "por", "favor", "muchas", "gracias", "tengo", "necesito",
  "solicito", "apoyo", "ayuda", "para", "aula", "salon", "laboratorio", "hoy", "mis", "que", "con", "del",
  "esta", "este", "esta", "los", "las", "una", "uno", "sin", "se", "ya", "no", "el", "la", "en", "al",
]);

export type ConversationOptions = {
  staffNames: ReadonlySet<string>;
  tiStaffNames: ReadonlySet<string>;
  windowMinutes: number;
  topicTerms?: readonly string[];
  categoryLabel?: string;
  senderCatalog?: SenderCatalog;
  /** Índice del último fragmento del reporte agrupado. */
  scanFromIndex?: number;
  /** Inicio real de la ventana: hora del primer fragmento. */
  windowStart?: Date;
};

export type TiResponseType = "SOLUCION_REAL" | "CONTEXTO_REAL";

export function classifyTiResponse(text: string): TiResponseType | null {
  const canonical = normalizeForAnalysis(text).canonical;
  if (!canonical) return null;
  // Un futuro («se regularizará», «se le marcará») jamás es una solución real.
  if (ACK_ONLY.test(canonical) || isAcknowledgement(text)) return null;
  if (!FUTURE.test(canonical) && SOLUTION_PATTERNS.some((pattern) => pattern.test(canonical))) return "SOLUCION_REAL";
  if (ACTION_PATTERNS.some((pattern) => pattern.test(canonical)) || CONTEXT_PATTERNS.some((pattern) => pattern.test(canonical))) {
    return "CONTEXTO_REAL";
  }
  return null;
}

function canonicalTokens(text: string): Set<string> {
  return new Set(normalizeForAnalysis(text).tokens.filter((token) => token.length > 2 && !STOPWORDS.has(token)));
}

function topicTermsOf(reportText: string, explicit: readonly string[] | undefined, categoryLabel: string | undefined): string[] {
  const terms = [...(explicit ?? [])];
  const configured = categoryLabel ? CATEGORY_TERMS[categoryLabel] ?? [] : [];
  terms.push(...configured);
  const tokens = canonicalTokens(reportText);
  // Si el reporte menciona un tema de otra categoría, también se acepta.
  for (const list of Object.values(CATEGORY_TERMS)) {
    if (list.some((term) => phraseTokens(term).some((token) => tokens.has(token)))) terms.push(...list);
  }
  return [...new Set(terms)];
}

function locationOf(text: string): string | null {
  const location = normalizeForAnalysis(text).location;
  return location ? normalize(location) : null;
}

type Evidence = {
  topic: boolean;
  location: boolean;
  mention: boolean;
  directReply: boolean;
  conflict: boolean;
  score: number;
  detail: string[];
};

function evidenceFor(
  report: Msg,
  candidate: Msg,
  options: ConversationOptions,
  explicitTerms?: readonly string[],
  directReply = false,
): Evidence {
  const reportTokens = canonicalTokens(report.text);
  const candidateTokens = canonicalTokens(candidate.text);
  const terms = topicTermsOf(report.text, explicitTerms ?? options.topicTerms, options.categoryLabel);
  const topic = terms.some((term) => phraseTokens(term).some((token) => candidateTokens.has(token)))
    || sharedTokens(report.text, candidate.text).length > 0;
  const reportLocation = locationOf(report.text);
  const candidateLocation = locationOf(candidate.text);
  const location = Boolean(reportLocation && candidateLocation && reportLocation === candidateLocation);
  const conflict = Boolean(reportLocation && candidateLocation && reportLocation !== candidateLocation);
  const first = normalize(report.sender).split(" ").find((part) => part.length > 3) ?? "";
  const mention = Boolean(first && normalize(candidate.text).includes(first));
  const score = (topic ? 2 : 0) + (location ? 2 : 0) + (mention ? 1 : 0) + (directReply ? 2 : 0);
  const detail: string[] = [];
  if (topic) detail.push("corresponde al asunto del reporte");
  if (location) detail.push("coincide la ubicación indicada");
  if (conflict) detail.push("la ubicación indicada es distinta");
  if (mention) detail.push("menciona al solicitante");
  if (directReply) detail.push("respuesta inmediata posterior al reporte");
  return { topic, location, mention, directReply, conflict, score, detail };
}

type BuiltLink = { link: MessageLink; evidence: Evidence };

function toLink(message: Msg, stage: ConversationStage, evidence: Evidence): BuiltLink {
  const detail = evidence.detail.length ? ` ${evidence.detail.join("; ")}.` : "";
  return {
    link: {
      messageId: message.id,
      position: message.position,
      sender: message.sender,
      text: message.text,
      date: message.dateString,
      time: message.time,
      stage,
      score: 2 + evidence.score,
      uncertain: false,
      isStaff: true,
      isTiStaff: true,
      evidence: [`Respuesta técnica concreta de personal TI dentro de ${CONTEXT_WINDOW_MINUTES} minutos.${detail}`],
      topicEvidence: evidence.topic,
      locationEvidence: evidence.location,
      authorEvidence: true,
    },
    evidence,
  };
}

/**
 * Busca reportes de docentes reconocidos que compitan por la misma respuesta.
 * Dos reportes sin evidencia diferencial (tema o ubicación) impiden el vínculo.
 */
function competingReports(
  messages: readonly Msg[],
  reportIndex: number,
  answerIndex: number,
  options: ConversationOptions,
  limit: number,
): Msg[] {
  const catalog = options.senderCatalog;
  if (!catalog) return [];
  const scanFrom = options.scanFromIndex ?? reportIndex;
  const competitors: Msg[] = [];
  for (let index = 0; index < answerIndex; index += 1) {
    if (index >= reportIndex && index <= scanFrom) continue;
    const message = messages[index];
    if (message.kind !== "chat") continue;
    if (identifySender(message.sender, catalog).role !== "docente") continue;
    if (detectRole(message, options.staffNames) !== "reporte" || isClosing(message.text)) continue;
    // Un reporte competing puede ser anterior al reporte actual: se mide su
    // distancia hasta la respuesta, no desde el inicio de la ventana del otro.
    const distanceToAnswer = (messages[answerIndex].date.getTime() - message.date.getTime()) / 60_000;
    if (distanceToAnswer < 0 || distanceToAnswer > limit) continue;
    competitors.push(message);
  }
  return competitors;
}

/**
 * Correlación deliberadamente estricta: sólo mensajes posteriores de personal
 * TI dentro de la ventana fija de 10 minutos que describan una solución o
 * acción técnica, con correspondencia de asunto/ubicación y sin competidor
 * equivalente. En fragmentados el escaneo parte del último fragmento, pero la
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
    // Sólo respuestas de personal TI identificado por catálogo pueden
    // contextualizar. Se usa senderKey para aceptar variantes de teléfono;
    // el conjunto normalizado queda como respaldo del contrato anterior.
    const fromCatalog = options.senderCatalog
      && identifySender(candidate.sender, options.senderCatalog).role === "ti";
    if (!fromCatalog && !isStaffSender(candidate.sender, options.tiStaffNames)) continue;
    const kind = classifyTiResponse(candidate.text);
    if (!kind) continue;
    const directReply = index === firstIndex
      && CONTEXT_PATTERNS.some((pattern) => pattern.test(normalizeForAnalysis(candidate.text).canonical))
      && !SOLUTION_PATTERNS.some((pattern) => pattern.test(normalizeForAnalysis(candidate.text).canonical));
    const evidence = evidenceFor(report, candidate, options, undefined, directReply);
    if (evidence.conflict || (!evidence.topic && !evidence.location && !evidence.directReply)) continue;

    const competitors = competingReports(messages, reportIndex, index, options, limit);
    const beaten = competitors.some((other) => {
      const otherEvidence = evidenceFor(other, candidate, options);
      return !otherEvidence.conflict && (
        otherEvidence.score >= evidence.score
        || (otherEvidence.topic && evidence.topic && !evidence.location && !evidence.mention && !evidence.directReply)
      );
    });
    if (beaten) continue;

    const stage = kind === "SOLUCION_REAL"
      ? "confirmacion_solucion"
      : FUTURE.test(normalizeForAnalysis(candidate.text).canonical)
        || CONTEXT_PATTERNS.some((pattern) => pattern.test(normalizeForAnalysis(candidate.text).canonical))
        ? "seguimiento"
        : "accion_tecnica";
    const built = toLink(candidate, stage, evidence);
    links.push(built.link);
  }

  const solution = links.find((link) => link.stage === "confirmacion_solucion") ?? null;
  const technicalAction = links.find((link) => link.stage === "accion_tecnica") ?? null;
  const contextualResponse = links.find((link) => link.stage === "seguimiento") ?? null;
  const tiLinks = links.filter((link) => link.isTiStaff);
  const suggestedStatus = solution ? "resuelto" : technicalAction ? "en_atencion" : "pendiente";
  const explanation = links.length
    ? `${links.length} respuesta(s) técnica(s) concreta(s) de personal TI dentro de ${limit} minutos; ${solution ? "hay solución explícita" : "no hay solución explícita"}.`
    : `Sin respuestas TI vinculables dentro de ${limit} minutos; se exigen tema/ubicación, autoría TI y ausencia de competidor equivalente. «Ok», «me acerco» y promesas futuras se descartan.`;

  return {
    reportId: report.id,
    reportPosition: report.position,
    links,
    requestLocation: null,
    displacement: null,
    technicalAction,
    contextualResponse,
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
