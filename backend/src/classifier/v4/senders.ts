import type { Msg } from "../../importer/whatsapp.js";
import { normalize } from "../../lib/text.js";
import { matchTeacher, type AliasRecord, type TeacherRecord } from "../../teachers/matching.js";
import { normalizeWhatsAppPhone } from "../../teachers/phone.js";

/**
 * Identificación de remitentes con catálogos institucionales.
 *
 * El rol NUNCA se infiere del texto: dos mensajes idénticos pueden tener roles
 * distintos según quién los envía. El nombre original de WhatsApp se conserva
 * intacto en el mensaje; aquí sólo se calcula una clave de comparación.
 */
export type SenderRole = "docente" | "ti" | "otra_area" | "desconocido";

export type SenderIdentity = {
  role: SenderRole;
  teacherId: string | null;
  teacherName: string | null;
  matchedAlias: string | null;
  reason: string;
};

export type SenderCatalog = {
  teachers: readonly TeacherRecord[];
  aliases: readonly AliasRecord[];
  teacherPhones: readonly { teacherId: string; normalizedNumber: string }[];
  tiAliases: readonly string[];
  otherAreaAliases: readonly string[];
};

/** Alias TI verificados en la conversación institucional y configurables por settings/env. */
export const DEFAULT_TI_ALIASES = [
  "OTTO TONSMANN",
  "+51 923 977 337",
  "923 977 337",
  "+51 977 278 918",
  "977 278 918",
  "Abel Sistemas",
  "Roger Mori Curwen",
] as const;

/** Otras áreas observadas como emisores de comunicados; ampliables por settings/env. */
export const DEFAULT_OTHER_AREA_ALIASES = [
  "Elga Vite",
  "+51 969 917 711",
  "969 917 711",
  "Área de Tópico",
  "Zarina Vite Jimenez",
] as const;

function phoneKey(value: string): string | null {
  const trimmed = value.trim();
  if (!/^\+?[\d][\d\s().-]{6,}$/.test(trimmed)) return null;
  try {
    return normalizeWhatsAppPhone(trimmed);
  } catch {
    return null;
  }
}

/**
 * Clave estricta: nombre completo normalizado o teléfono nacional. Nunca busca
 * tokens sueltos, para que "Julio Otto" no se confunda con "OTTO TONSMANN".
 */
export function senderKey(value: string): string {
  const phone = phoneKey(value);
  if (phone) return `tel:${phone}`;
  return `name:${normalize(value)}`;
}

function keySet(values: readonly string[]): Set<string> {
  return new Set(values.map((value) => senderKey(value)).filter((key) => key.length > 5));
}

export function buildSenderCatalog(input: {
  teachers?: readonly TeacherRecord[];
  aliases?: readonly AliasRecord[];
  teacherPhones?: readonly { teacherId: string; normalizedNumber: string }[];
  tiAliases?: readonly string[];
  otherAreaAliases?: readonly string[];
}): SenderCatalog {
  return {
    teachers: input.teachers ?? [],
    aliases: input.aliases ?? [],
    teacherPhones: input.teacherPhones ?? [],
    tiAliases: [...new Set([...DEFAULT_TI_ALIASES, ...(input.tiAliases ?? [])])],
    otherAreaAliases: [...new Set([...DEFAULT_OTHER_AREA_ALIASES, ...(input.otherAreaAliases ?? [])])],
  };
}

export function identifySender(sender: string, catalog: SenderCatalog): SenderIdentity {
  const key = senderKey(sender);
  const ti = keySet(catalog.tiAliases);
  if (key.length > 5 && ti.has(key)) {
    return {
      role: "ti",
      teacherId: null,
      teacherName: null,
      matchedAlias: sender,
      reason: "Personal TI identificado por catálogo: sus mensajes sólo contextualizan, no generan incidencias.",
    };
  }

  const otherArea = keySet(catalog.otherAreaAliases);
  if (key.length > 5 && otherArea.has(key)) {
    return {
      role: "otra_area",
      teacherId: null,
      teacherName: null,
      matchedAlias: sender,
      reason: "Otra área institucional identificada por catálogo; se excluye del perfil Incidencias TI.",
    };
  }

  const phone = phoneKey(sender);
  const phoneMatches = phone
    ? catalog.teacherPhones.filter((item) => item.normalizedNumber === phone)
    : [];
  if (phoneMatches.length === 1) {
    const teacher = catalog.teachers.find((item) => item.id === phoneMatches[0].teacherId);
    if (teacher) {
      return {
        role: "docente",
        teacherId: teacher.id,
        teacherName: teacher.fullName,
        matchedAlias: phone,
        reason: "Docente reconocido por número de WhatsApp activo exacto.",
      };
    }
  }
  if (phoneMatches.length > 1) {
    return {
      role: "desconocido",
      teacherId: null,
      teacherName: null,
      matchedAlias: null,
      reason: "El número coincide con más de un registro activo; requiere revisión administrativa.",
    };
  }

  // Coincidencia exacta por clave (incluye alias telefónicos), sin comparar tokens sueltos.
  const exactTeacher = catalog.teachers.find((teacher) => senderKey(teacher.fullName) === key);
  if (exactTeacher) {
    return {
      role: "docente",
      teacherId: exactTeacher.id,
      teacherName: exactTeacher.fullName,
      matchedAlias: sender,
      reason: "Docente reconocido por nombre completo en el catálogo institucional.",
    };
  }
  const exactAlias = catalog.aliases.find((alias) => senderKey(alias.alias) === key);
  if (exactAlias) {
    const teacher = catalog.teachers.find((item) => item.id === exactAlias.teacherId);
    return {
      role: "docente",
      teacherId: exactAlias.teacherId,
      teacherName: teacher?.fullName ?? null,
      matchedAlias: exactAlias.alias,
      reason: "Docente reconocido por alias exacto del catálogo institucional.",
    };
  }

  const match = matchTeacher(sender, catalog.teachers, catalog.aliases);
  if (match.autoLink && match.suggestion && ["exacto", "alias", "normalizado"].includes(match.suggestion.method)) {
    return {
      role: "docente",
      teacherId: match.suggestion.teacherId,
      teacherName: match.suggestion.fullName,
      matchedAlias: match.suggestion.fullName,
      reason: "Docente reconocido por coincidencia exacta, alias o normalizada del catálogo.",
    };
  }

  return {
    role: "desconocido",
    teacherId: null,
    teacherName: null,
    matchedAlias: null,
    reason: "Remitente no identificado en los catálogos institucionales; no se selecciona automáticamente.",
  };
}

/** Identidades alineadas con el arreglo original de mensajes. */
export function identifyMessages(messages: readonly Msg[], catalog: SenderCatalog): SenderIdentity[] {
  return messages.map((message) => identifySender(message.sender, catalog));
}

/** Nombres normalizados para la correlación de respuestas TI. */
export function tiStaffNameSet(catalog: SenderCatalog): Set<string> {
  return new Set(catalog.tiAliases.map((alias) => normalize(alias)));
}
