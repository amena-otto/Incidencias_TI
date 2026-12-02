import type { Msg } from "../importer/whatsapp.js";
import { canonicalize, normalize } from "../lib/text.js";

export type MessageRole =
  | "reporte"
  | "respuesta"
  | "seguimiento"
  | "confirmacion"
  | "ack"
  | "agradecimiento"
  | "comunicado"
  | "multimedia"
  | "sistema"
  | "no_relacionado";

const SOLUTION_VERB = "(?:solucionado|solucionada|soluciono|resuelto|resuelta|resolvio|regularizado|regularizo|regularizada|reparado|habilitado|corregido|abierto|conectado|cambiado|actualizado|configurado)";
const SOLUTION = new RegExp(`\\b(?:se|ya|listo|quedo)\\b.{0,50}\\b${SOLUTION_VERB}\\b|\\b${SOLUTION_VERB}\\b`, "i");
const FOLLOW_UP = /\b(?:se verifica|voy a verificar|voy a revisar|verificando|me acerco|me estoy acercando|ya voy|voy|en camino|revisando|estoy revisando|lo reviso|recepcionado|recibido|se estar[aá] coordinando|en un momento me acerco)\b/i;
const ACK = /\b(?:ok|okey|okay|listo|ya|entendido|aceptado|de acuerdo)\b/i;
const THANKS = /^\s*(?:muchas )?gracias\b|\bgracias por (?:reportar|informar|avizar|avisar)\b/i;
const BROADCAST = /\b(?:comunicado|se les comunica|se les recuerda|se les informa|recordatorio|tengan presente)\b/i;

/**
 * Comunicados administrativos: se evalúa el asunto completo, no una palabra
 * suelta como «laboratorio». Una solicitud o falla concreta nunca es comunicado.
 */
const ANNOUNCEMENT = /\b(?:comunicado|se\s+les\s+(?:hace\s+de\s+conocimiento|comunica|informa|recuerda|agradece)|se\s+(?:envia|envio|remito|remite|comparte|publica|entrega|hace\s+de\s+conocimiento)\b.{0,100}\b(?:programacion|cronograma|horario|informe|listado|relacion|evaluacion|laboratorio)|recordatorio|tengan\s+presente|atte\.|direccion\s+academica)\b/i;

const REQUEST_OR_FAILURE = /\b(?:solicit\w*|pid\w*|requier\w*|necesit\w*|ayud\w*|apoy\w*|no\s+funciona|falla\w*|problema\w*|inconveniente\w*|no\s+puedo|no\s+hay\s+internet|sin\s+conexion)\b/i;

/**
 * Objetos propios de otras áreas. Se combinan con una intención (pedido,
 * envío, queja o estado) para evaluar el asunto completo y no una palabra suelta.
 */
const OUT_OF_SCOPE_OBJECT = /\b(?:biopacks?|material(?:es)?|insumos?|sillas?|taburetes?|mobiliario|limpieza|ruido\s+por\s+los\s+trabajos|programaci[oó]n|cronograma|horario\s+de\s+laboratorio|apertura|aperturar|abrir|tomacorrientes?|enchufes?|corriente|electricidad|iluminaci[oó]n|ventilador|mercurio|dengue|zancudos|riesgo\s+sanitario)\b|\b(?:solicitud|pedido)\s+de\s+laboratorios?\b/i;

const OUT_OF_SCOPE_INTENT = /\b(?:solicit\w*|pid\w*|requier\w*|necesit\w*|falt\w*|env[ií]\w*|remit\w*|entrega\w*|facilit\w*|alcanz\w*|apertur\w*|abr\w*|podr[ií]an|pueden|favor|porfavor|hay\s+oportunidad|se\s+(?:encontr[oó]|est[aá]\s+generando|hace|realiza)|tener\s+en\s+cuenta|tengan\s+en\s+cuenta|consider\w*|est[aá]\s+cerrad[ao]|se\s+cerrad[ao]|soluci[oó]n)\b/i;

/** Asuntos ajenos a TI que deben descartarse por el asunto completo. */
const OUT_OF_SCOPE_SUBJECT = new RegExp(
  `(?:${OUT_OF_SCOPE_OBJECT.source})(?:.{0,120})(?:${OUT_OF_SCOPE_INTENT.source})|(?:${OUT_OF_SCOPE_INTENT.source})(?:.{0,120})(?:${OUT_OF_SCOPE_OBJECT.source})`,
  "i",
);

/**
 * Confirmaciones cortas tipo "ok". Por sí solas NO prueban intervención de TI:
 * la correlación exige además identidad de personal y señales contextuales.
 */
export function isAcknowledgement(text: string): boolean {
  const canonical = canonicalize(text);
  return ACK.test(canonical) && canonical.split(" ").length <= 6 && !isExplicitSolution(text) && !FOLLOW_UP.test(canonical);
}

export function isStaffSender(sender: string, staffNames: ReadonlySet<string>): boolean {
  return staffNames.has(normalize(sender));
}

export function isExplicitSolution(text: string): boolean {
  return SOLUTION.test(canonicalize(text));
}

export function isFollowUp(text: string): boolean {
  return FOLLOW_UP.test(canonicalize(text)) && !isExplicitSolution(text);
}

/** Comunicado institucional: requiere intención informativa y ausencia de pedido/falla. */
export function isAnnouncement(text: string): boolean {
  const canonical = canonicalize(text);
  if (!canonical) return false;
  return (ANNOUNCEMENT.test(canonical) || BROADCAST.test(canonical)) && !REQUEST_OR_FAILURE.test(canonical);
}

/**
 * Descarta materiales, insumos, mobiliario, limpieza, aperturas y programación
 * administrativa evaluando el asunto completo. «No funciona Internet en el
 * laboratorio» y «Solicito apoyo en el laboratorio» NO se descartan.
 */
export function isOutOfScopeSubject(text: string): boolean {
  const canonical = canonicalize(text);
  if (!canonical || isAnnouncement(canonical)) return false;
  return OUT_OF_SCOPE_SUBJECT.test(canonical);
}

/** Distingue solicitudes, respuestas, seguimientos, soluciones y comunicados. */
export function detectRole(message: Msg, staffNames: ReadonlySet<string>): MessageRole {
  if (message.kind === "multimedia") return "multimedia";
  if (message.kind === "system" || message.kind === "deleted") return "sistema";
  const text = canonicalize(message.text);
  if (!text) return "no_relacionado";
  if (isExplicitSolution(message.text)) return "confirmacion";
  if (isAnnouncement(message.text) || BROADCAST.test(text)) return "comunicado";
  if (THANKS.test(text)) return "agradecimiento";
  if (isAcknowledgement(message.text)) return "ack";
  const staff = isStaffSender(message.sender, staffNames);
  if (staff) return isFollowUp(message.text) ? "seguimiento" : "respuesta";
  if (FOLLOW_UP.test(text)) return "seguimiento";
  return "reporte";
}
