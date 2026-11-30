import { sha256 } from "./validation.js";

/** Normalización base: minúsculas, sin tildes, sin signos de puntuación. */
export function normalize(value: string): string {
  return value
    .toLocaleLowerCase("es")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Correcciones frecuentes y expresiones coloquiales peruanas. */
const CORRECTIONS: Record<string, string> = {
  kaptop: "laptop",
  laptopa: "laptop",
  computadora: "computadora",
  coneccion: "conexion",
  conectividad: "conectividad",
  intermet: "internet",
  interne: "internet",
  interner: "internet",
  wifi: "wifi",
  "wi fi": "wifi",
  proyektor: "proyector",
  proyector: "proyector",
  impresora: "impresora",
  emprenta: "impresora",
  asistencia: "asistencia",
  marcacion: "marcacion",
  marcaje: "marcacion",
  kiero: "quiero",
  qno: "no",
  xfa: "por favor",
  lab: "laboratorio",
  salon: "salon",
  aula: "aula",
};

const SYNONYMS: Record<string, string> = {
  computador: "computadora",
  pc: "computadora",
  cpu: "computadora",
  equipo: "computadora",
  celular: "telefono",
  cel: "telefono",
  retroproyector: "proyector",
  tv: "televisor",
  pantalla: "pantalla",
  teclado: "teclado",
  raton: "mouse",
  net: "internet",
  conexion: "conexion",
  senal: "conexion",
  cobertura: "conexion",
  tinta: "impresora",
  toner: "impresora",
  imprimir: "impresora",
  planilla: "asistencia",
  entrada: "ingreso",
  finalizar: "salida",
  registre: "marcacion",
  registrado: "marcacion",
  registrar: "marcacion",
  llavero: "ambiente",
  llave: "ambiente",
  silla: "mobiliario",
  taburete: "mobiliario",
  escritorio: "mobiliario",
  luz: "electricidad",
  enchufe: " electricidad".trim(),
  tomacorriente: "electricidad",
};

/** Texto canónico usado por el clasificador y la comparación de docentes. */
export function canonicalize(value: string): string {
  const normalized = normalize(value)
    .replace(/\bwi fi\b/g, "wifi")
    .replace(/\bx favor\b/g, "por favor");
  return normalized
    .split(" ")
    .map((word) => CORRECTIONS[word] ?? SYNONYMS[word] ?? word)
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
}

export function tokenize(value: string): string[] {
  const text = canonicalize(value);
  return text ? text.split(" ") : [];
}

export function sharedTokens(a: string, b: string): string[] {
  const setB = new Set(tokenize(b));
  const stop = new Set(["de", "la", "el", "los", "las", "que", "por", "para", "con", "un", "una", "mi", "se", "no", "me", "al", "en", "es", "su", "ya"]);
  return [...new Set(tokenize(a))].filter((token) => token.length > 2 && !stop.has(token) && setB.has(token));
}

function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;
  let previous = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    const current = [i];
    for (let j = 1; j <= b.length; j += 1) {
      current[j] = Math.min(current[j - 1] + 1, previous[j] + 1, previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    previous = current;
  }
  return previous[b.length];
}

/** Similitud 0..1 basada en distancia de edición; para sugerencias, nunca para guardado automático. */
export function similarity(a: string, b: string): number {
  const left = canonicalize(a);
  const right = canonicalize(b);
  if (!left || !right) return 0;
  const distance = levenshtein(left, right);
  return Math.max(0, 1 - distance / Math.max(left.length, right.length));
}

export function wordSimilarity(a: string, b: string): number {
  const left = tokenize(a).sort();
  const right = tokenize(b).sort();
  if (!left.length || !right.length) return 0;
  const intersection = left.filter((token, index) => token === right[index]).length;
  const union = new Set([...left, ...right]).size;
  return union ? intersection / union : 0;
}

export function extractLocation(value: string): string | null {
  const match = canonicalize(value).match(/\b(?:aula|laboratorio|salon|computo|bano)\s+(?:\d+[a-z]?|[a-z]+)/);
  return match?.[0] ?? null;
}

export function stableMessageFingerprint(input: {
  date: string;
  time: string;
  sender: string;
  text: string;
  conversationKey?: string;
  position?: number;
}): string {
  return sha256(
    input.date,
    input.time,
    normalize(input.sender),
    normalize(input.text),
    input.conversationKey ?? "",
    input.position ?? "",
  );
}
