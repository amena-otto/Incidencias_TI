import type { Msg } from "../../importer/whatsapp.js";
import { detectRole } from "../message-kind.js";
import { detect } from "./detector.js";
import { normalizeForAnalysis } from "./normalize.js";
import type { DictionarySnapshot } from "./types.js";

/**
 * Agrupación de mensajes fragmentados.
 *
 * WhatsApp suele partir una misma solicitud en varios mensajes consecutivos:
 * un saludo, la descripción del problema y una posdata. El clasificador debe
 * leerlos como una sola solicitud sin fusionar pedidos independientes.
 */
export type MessageGroup = {
  /** Índice del primer fragmento dentro del arreglo original. */
  startIndex: number;
  /** Índice del último fragmento dentro del arreglo original. */
  endIndex: number;
  first: Msg;
  last: Msg;
  sender: string;
  fragments: Msg[];
  /** Texto combinado: conserva cada fragmento original separado por saltos de línea. */
  text: string;
};

export type GroupingOptions = {
  dictionary: DictionarySnapshot;
  staffNames?: ReadonlySet<string>;
  /** Ventana máxima para considerar fragmentos de una misma solicitud. */
  windowMinutes?: number;
};

const GROUP_WINDOW_MINUTES = 10;

const GREETING_ONLY = /^(?:buen(?:os|as)\s+(?:dias|tardes|noches)|hola|estimad[oa]s?|saludos|gracias(?:\s+por\s+todo)?|muchas\s+gracias|ok(?:ey|ay)?|de\s+acuerdo|entendido|recibido|listo)[\s!.,)]*$/i;

/**
 * Cierres de conversación: confirman que el problema ya se atendió o agradecen
 * el apoyo. No abren una incidencia nueva ni se fusionan con el reporte previo.
 * `detectRole` puede no reconocer formas como «ya lo solucioné», por eso el
 * corte se aplica aquí de forma explícita.
 */
const CLOSING = /\b(?:ya\s+(?:lo\s+|se\s+)?(?:solucion[eé]|solucion[oó]|resolv[ií]|resolvi[oó]|arregl[eé]|arregl[oó]|qued[oó]|est[aá]|funciona|conecta|proyecta)|ya\s+(?:lo\s+)?(?:solucion\w*|resolv\w*)|qued[oó]\s+(?:listo|solucionado|regularizado|conectado|arreglado)|se\s+(?:solucion[oó]|resolvi[oó]|arregl[oó]|regulariz[oó])|(?:muchas\s+)?gracias\s+por\s+(?:la\s+|su\s+)?(?:ayuda|atenci[oó]n|apoyo|gesti[oó]n))\b/i;

/** Un saludo o cortesía aislada no debe generar una incidencia. */
export function isCourtesyOnly(text: string): boolean {
  const canonical = normalizeForAnalysis(text).canonical;
  if (!canonical) return true;
  return GREETING_ONLY.test(text.trim()) || GREETING_ONLY.test(canonical);
}

/** Un cierre afirma que el problema ya quedó atendido; no es un nuevo reporte. */
export function isClosing(text: string): boolean {
  const canonical = normalizeForAnalysis(text).canonical;
  if (!canonical) return false;
  // «No se solucionó», «aún no funciona» siguen siendo reportes válidos.
  const pending = /\b(?:no|aun|a[uú]n|sigue|siguen|todav[ií]a)\b.{0,40}\b(?:solucion\w*|resolv\w*|arregl\w*|funciona\w*|conecta\w*)\b/i;
  if (pending.test(canonical)) return false;
  return CLOSING.test(canonical);
}

function specificCategory(text: string, dictionary: DictionarySnapshot): string | null {
  const detection = detect(text, dictionary);
  if (!detection || detection.generic || detection.ambiguous) return null;
  return detection.categoryLabel;
}

function withinWindow(first: Msg, candidate: Msg, minutes: number): boolean {
  const elapsed = (candidate.date.getTime() - first.date.getTime()) / 60_000;
  return Number.isFinite(elapsed) && elapsed >= 0 && elapsed <= minutes;
}

function buildGroup(fragments: Msg[], startIndex: number): MessageGroup {
  const first = fragments[0];
  const last = fragments[fragments.length - 1];
  return {
    startIndex,
    endIndex: startIndex + fragments.length - 1,
    first,
    last,
    sender: first.sender,
    fragments,
    text: fragments.map((fragment) => fragment.text).join("\n"),
  };
}

/**
 * Recorre la conversación y agrupa únicamente fragmentos consecutivos del mismo
 * remitente. Un mensaje de otra persona, un multimedia o una respuesta de TI
 * corta el grupo. Dos problemas específicos de categorías distintas no se unen.
 */
export function groupMessages(messages: readonly Msg[], options: GroupingOptions): MessageGroup[] {
  const staffNames = options.staffNames ?? new Set<string>();
  const windowMinutes = Math.min(options.windowMinutes ?? GROUP_WINDOW_MINUTES, GROUP_WINDOW_MINUTES);
  const groups: MessageGroup[] = [];
  let current: Msg[] = [];
  let currentStart = 0;
  let currentCategories = new Set<string>();

  const flush = () => {
    if (current.length) groups.push(buildGroup(current, currentStart));
    current = [];
    currentCategories = new Set<string>();
  };

  messages.forEach((message, index) => {
    const role = message.kind === "chat" ? detectRole(message, staffNames) : "no_relacionado";
    // Una confirmación de cierre corta el grupo y nunca inicia uno nuevo.
    const closing = message.kind === "chat" && isClosing(message.text);
    const groupable = message.kind === "chat" && role === "reporte" && !closing;
    // Un audio o imagen del mismo remitente no rompe la solicitud: el texto que
    // llega después sigue perteneciendo al mismo pedido (no se agrega el binario).
    const sameSenderMedia = message.kind === "multimedia"
      && current.length > 0 && current[0].sender === message.sender;
    if (!groupable) {
      if (!sameSenderMedia) flush();
      return;
    }

    const category = specificCategory(message.text, options.dictionary);
    const sameSender = current.length > 0 && current[0].sender === message.sender;
    const adjacent = current.length > 0 && withinWindow(current[0], message, windowMinutes);
    const distinctProblem = Boolean(category && currentCategories.size > 0
      && [...currentCategories].every((existing) => existing !== category));

    if (current.length && sameSender && adjacent && !distinctProblem) {
      current.push(message);
      if (category) currentCategories.add(category);
      return;
    }

    flush();
    // Una cortesía aislada no abre un grupo: se descarta sin generar candidato.
    if (isCourtesyOnly(message.text)) return;
    current = [message];
    currentStart = index;
    currentCategories = category ? new Set([category]) : new Set<string>();
  });
  flush();

  return groups;
}
