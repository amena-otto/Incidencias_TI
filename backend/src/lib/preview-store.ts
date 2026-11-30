import { randomBytes } from "node:crypto";
import { errors } from "./http.js";

type Entry<T> = { value: T; expiresAt: number };
const store = new Map<string, Entry<unknown>>();
const DEFAULT_TTL = 30 * 60 * 1000;

/**
 * Almacén temporal en memoria para previsualizaciones. El token es aleatorio
 * y el contenido nunca viaja de vuelta desde el cliente en la confirmación.
 * En despliegues multi-instancia debe sustituirse por una tabla con expiración.
 */
export function createPreview<T>(value: T, ttlMs = DEFAULT_TTL): string {
  const token = randomBytes(32).toString("base64url");
  store.set(token, { value, expiresAt: Date.now() + ttlMs });
  return token;
}

export function getPreview<T>(token: string): T {
  const entry = store.get(token);
  if (!entry) throw errors.notFound("La previsualización no existe o ya fue confirmada");
  if (entry.expiresAt < Date.now()) {
    store.delete(token);
    throw errors.gone("La previsualización expiró. Vuelve a analizar el archivo.");
  }
  return entry.value as T;
}

export function consumePreview<T>(token: string): T {
  const value = getPreview<T>(token);
  store.delete(token);
  return value;
}
