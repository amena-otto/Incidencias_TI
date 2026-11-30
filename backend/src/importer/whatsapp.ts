import { createHash } from "node:crypto";

export type MessageKind = "chat" | "system" | "deleted" | "multimedia";

export type Msg = {
  /** Huella estable calculada a partir de los datos originales del mensaje. */
  id: string;
  /** Posición 1-based dentro de la conversación. */
  position: number;
  /** Instante UTC equivalente a la hora local de America/Lima. */
  date: Date;
  /** Fecha local de Lima en formato YYYY-MM-DD. */
  dateString: string;
  /** Hora local original normalizada a HH:mm (24 horas). */
  time: string;
  sender: string;
  /** Mensaje original, sin reescribir su contenido. */
  text: string;
  kind: MessageKind;
  /** false para system/deleted/multimedia sin descripción. */
  interpretable: boolean;
  conversationKey?: string;
};

export type ParseResult = {
  messages: Msg[];
  detectedFormat: "android" | "ios" | "desktop" | "desconocido";
  skippedSystem: number;
  skippedMultimedia: number;
  invalidDates: number;
};

const HEADER = /^\[?(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{2,4})[, ]{1,2}(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(a\.?\s*m\.?|p\.?\s*m\.?|am|pm)?\]?\s*(?:-\s*)?(.+?):\s?(.*)$/i;
const DATE_PREFIX = /^\[?(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{2,4})[, ]{1,2}(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(a\.?\s*m\.?|p\.?\s*m\.?|am|pm)?\]?\s*(?:-\s*)?(.*)$/i;

const MULTIMEDIA = /^(?:<)?(?:multimedia omitido|imagen(?:es)? omitid[ao]s?|video omitido|v[ií]deo omitido|audio omitido|documento omitido|archivo omitido|foto omitida|sticker omitido|gif omitido|ubicaci[oó]n omitida|contacto omitido)(?:>)?[.!]?$/i;
const DELETED = /(?:elimin[oó] este mensaje|mensaje eliminado|message was deleted|se elimin[oó] este mensaje)/i;
const SYSTEM = /(?:cambi[oó] el asunto|se uni[oó] al grupo|sal[ió] del grupo|cambiO el numero|nuevo administrador|comenz[oó] a usar|mensajes y llamadas|fin del mensaje|empezando|guardado en este chat|cifrado de extremo|a(?:n|ñ)ad[ió] a)/i;
const DIRECTIONAL = /[\u200e\u200f\u202a-\u202e]/g;

const limaFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Lima",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

function limaDateString(instant: Date): string {
  return limaFormatter.format(instant);
}

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function toHour24(rawHour: string, meridiem?: string): number | null {
  let hour = Number(rawHour);
  if (!Number.isInteger(hour) || hour < 0 || hour > 23) return null;
  // Se eliminan puntos y espacios para aceptar "a. m.", "a.m.", "am", etc.
  const marker = meridiem?.replace(/[^a-z]/gi, "").toLowerCase() ?? "";
  if (marker) {
    // Con indicador AM/PM la hora base debe estar entre 1 y 12.
    if (hour < 1 || hour > 12) return null;
    if (marker === "pm") {
      if (hour !== 12) hour += 12;
    } else if (marker === "am") {
      if (hour === 12) hour = 0;
    } else {
      return null;
    }
  }
  // Sin indicador se conserva la hora 0..23 de las exportaciones de 24 horas.
  return hour;
}

function buildDate(a: string, b: string, rawYear: string, hour: number, minute: number, second: number, monthFirst: boolean): Date | null {
  const year = rawYear.length === 2 ? 2000 + Number(rawYear) : Number(rawYear);
  let month = Number(monthFirst ? a : b);
  let day = Number(monthFirst ? b : a);
  if (month > 12 && day <= 12) [month, day] = [day, month];
  if (!Number.isInteger(year) || year < 2000 || year > 2100) return null;
  if (!Number.isInteger(month) || month < 1 || month > 12) return null;
  if (!Number.isInteger(day) || day < 1 || day > daysInMonth(year, month)) return null;
  if (!Number.isInteger(minute) || minute < 0 || minute > 59) return null;
  if (!Number.isInteger(second) || second < 0 || second > 59) return null;
  // Perú no usa horario de verano: -05:00 durante todo el año.
  const wallClockUtc = Date.UTC(year, month - 1, day, hour, minute, second);
  return new Date(wallClockUtc + 5 * 60 * 60 * 1000);
}

function detectFormat(source: string): ParseResult["detectedFormat"] {
  const firstLines = source.split("\n").slice(0, 30);
  if (firstLines.some((line) => /^\[\d{1,2}[\/.-]\d{1,2}[\/.-]\d{2,4},.*(?:a\.?m\.?|p\.?m\.?)/i.test(line))) return "ios";
  if (firstLines.some((line) => /^\[\d{1,2}[\/.-]\d{1,2}[\/.-]\d{2,4},/.test(line))) return "android";
  if (firstLines.some((line) => /^\d{1,2}[\/.-]\d{1,2}[\/.-]\d{2,4}.*\s-\s/.test(line))) return "desktop";
  return "desconocido";
}

function makeId(message: Omit<Msg, "id">): string {
  return createHash("sha256")
    .update([
      message.conversationKey ?? "",
      message.position,
      message.dateString,
      message.time,
      message.sender,
      message.text,
    ].join("\u0000"))
    .digest("hex");
}

export function parseConversation(source: string, options: { conversationKey?: string; monthFirst?: boolean } = {}): ParseResult {
  const normalizedSource = source.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  const lines = normalizedSource.split("\n");
  const messages: Msg[] = [];
  let skippedSystem = 0;
  let skippedMultimedia = 0;
  let invalidDates = 0;

  for (const rawLine of lines) {
    const line = rawLine.replace(DIRECTIONAL, "").replace(/^\uFEFF/, "");
    if (!line.trim()) continue;

    const headerMatch = line.match(HEADER);
    if (headerMatch) {
      const [, a, b, rawYear, rawHour, minute, rawSecond, meridiem, rawSender, body] = headerMatch;
      const hour = toHour24(rawHour, meridiem);
      const date = hour === null ? null : buildDate(a, b, rawYear, hour, Number(minute), Number(rawSecond ?? "0"), options.monthFirst ?? false);
      if (!date) {
        invalidDates += 1;
        continue;
      }
      const sender = rawSender.trim();
      const text = body.replace(/\s+$/g, "");
      const kind: MessageKind = MULTIMEDIA.test(text.trim())
        ? "multimedia"
        : DELETED.test(text)
          ? "deleted"
          : SYSTEM.test(sender) || SYSTEM.test(text)
            ? "system"
            : "chat";
      if (kind !== "chat") skippedMultimedia += 1;

      const base: Omit<Msg, "id"> = {
        position: messages.length + 1,
        date,
        dateString: limaDateString(date),
        time: `${String(hour).padStart(2, "0")}:${minute}`,
        sender,
        text,
        kind,
        interpretable: kind === "chat",
        conversationKey: options.conversationKey,
      };
      messages.push({ ...base, id: makeId(base) });
      continue;
    }

    const prefixMatch = line.match(DATE_PREFIX);
    if (prefixMatch) {
      // Línea con fecha pero sin remitente: sistema, multimedia o eliminado.
      // Nunca se agrega al mensaje anterior.
      skippedSystem += 1;
      const rawBody = prefixMatch[8] ?? "";
      const kind: MessageKind = MULTIMEDIA.test(rawBody.trim()) || DELETED.test(rawBody) ? "multimedia" : "system";
      if (kind === "multimedia") skippedMultimedia += 1;
      const hour = toHour24(prefixMatch[4], prefixMatch[7]);
      const date = hour === null ? null : buildDate(prefixMatch[1], prefixMatch[2], prefixMatch[3], hour, Number(prefixMatch[5]), Number(prefixMatch[6] ?? "0"), options.monthFirst ?? false);
      if (!date) {
        invalidDates += 1;
        continue;
      }
      const base: Omit<Msg, "id"> = {
        position: messages.length + 1,
        date,
        dateString: limaDateString(date),
        time: `${String(hour).padStart(2, "0")}:${prefixMatch[5]}`,
        sender: "Sistema",
        text: rawBody.trim(),
        kind,
        interpretable: false,
        conversationKey: options.conversationKey,
      };
      messages.push({ ...base, id: makeId(base) });
      continue;
    }

    if (SYSTEM.test(line) || DELETED.test(line) || MULTIMEDIA.test(line.trim())) {
      skippedSystem += 1;
      if (MULTIMEDIA.test(line.trim()) || DELETED.test(line)) skippedMultimedia += 1;
      continue;
    }

    const previous = messages[messages.length - 1];
    if (previous && previous.kind === "chat") {
      previous.text += `\n${line}`;
      previous.id = makeId(previous);
    }
  }

  return {
    messages,
    detectedFormat: detectFormat(normalizedSource),
    skippedSystem,
    skippedMultimedia,
    invalidDates,
  };
}

/** API de compatibilidad con el clasificador y las pruebas existentes. */
export function parseChat(source: string): Msg[] {
  return parseConversation(source).messages;
}
