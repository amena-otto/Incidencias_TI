import type { AuthState } from "./types";

/**
 * La URL siempre es relativa por defecto: Vite proxya `/api` al backend en
 * desarrollo y el mismo dominio sirve la API en producción. VITE_API_URL sólo
 * se usa para despliegues con dominio separado (requiere FRONTEND_ORIGIN).
 */
const configuredBase = (import.meta.env.VITE_API_URL ?? "/api").trim();
export const API_BASE = (configuredBase.replace(/\/+$/, "") || "/api") as string;

let csrfToken = "";

export function setCsrfToken(token?: string | null): void {
  csrfToken = token?.trim() ?? "";
}

export function getCsrfToken(): string {
  return csrfToken;
}

function url(path: string): string {
  return `${API_BASE}${path.startsWith("/") ? path : `/${path}`}`;
}

export class ApiError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly status: number,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

type Envelope<T> =
  | { ok: true; data: T; meta?: Record<string, unknown> }
  | { ok: false; error: { code: string; message: string; details?: unknown } };

function bodyInit(body: unknown): RequestInit {
  if (body instanceof FormData) return { body };
  if (body === undefined) return {};
  return { body: JSON.stringify(body) };
}

export async function apiFetch<T>(path: string, options: RequestInit = {}): Promise<{ data: T; meta?: Record<string, unknown> }> {
  const method = (options.method ?? "GET").toUpperCase();
  const headers = new Headers(options.headers);
  const isForm = options.body instanceof FormData;

  if (options.body !== undefined && !isForm && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  if (["POST", "PUT", "PATCH", "DELETE"].includes(method) && csrfToken) {
    headers.set("X-CSRF-Token", csrfToken);
  }

  let response: Response;
  try {
    response = await fetch(url(path), { ...options, method, headers, credentials: "include" });
  } catch {
    throw new ApiError("NETWORK_ERROR", "No se pudo conectar con la API. Verifica que el backend esté en ejecución.", 0);
  }

  const raw = await response.text();
  let envelope: Envelope<T> | null = null;
  if (raw) {
    try {
      envelope = JSON.parse(raw) as Envelope<T>;
    } catch {
      envelope = null;
    }
  }

  if (!envelope) {
    throw new ApiError(
      "INVALID_RESPONSE",
      response.ok ? "La API devolvió una respuesta inesperada." : `El servidor respondió con estado ${response.status}.`,
      response.status,
    );
  }
  if (!envelope.ok) {
    if (response.status === 401) setCsrfToken("");
    throw new ApiError(envelope.error.code, envelope.error.message, response.status, envelope.error.details);
  }
  return { data: envelope.data, meta: envelope.meta };
}

export const api = {
  get: <T>(path: string) => apiFetch<T>(path),
  post: <T>(path: string, body?: unknown) => apiFetch<T>(path, { method: "POST", ...bodyInit(body) }),
  patch: <T>(path: string, body?: unknown) => apiFetch<T>(path, { method: "PATCH", ...bodyInit(body) }),
  del: <T>(path: string) => apiFetch<T>(path, { method: "DELETE" }),
};

/** Las descargas usan la misma cookie de sesión; no necesitan CSRF (GET). */
export function downloadUrl(path: string): string {
  return url(path);
}

export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  if (error instanceof Error) return error.message;
  if (typeof error === "object" && error !== null && "message" in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === "string") return message;
  }
  return "Ocurrió un error inesperado.";
}

export function query(params: Record<string, string | number | boolean | undefined | null>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === "") continue;
    search.set(key, String(value));
  }
  const result = search.toString();
  return result ? `?${result}` : "";
}

export type { AuthState };
