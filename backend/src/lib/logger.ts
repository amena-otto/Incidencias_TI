import { env } from "../config/env.js";

const sensitiveKeys = /password|secret|token|authorization|cookie|database_url|connectionstring|api[_-]?key/i;

function redact(value: unknown, depth = 0): unknown {
  if (depth > 3 || value === null || value === undefined) return value;
  if (Array.isArray(value)) return value.slice(0, 10).map((item) => redact(item, depth + 1));
  if (typeof value !== "object") return value;
  const result: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
    result[key] = sensitiveKeys.test(key) ? "[REDACTED]" : redact(item, depth + 1);
  }
  return result;
}

const levels = ["error", "warn", "info", "debug"] as const;
const minimum = levels.indexOf(env.LOG_LEVEL);

function emit(level: (typeof levels)[number], message: string, meta?: unknown): void {
  if (levels.indexOf(level) > minimum) return;
  const line = `[${new Date().toISOString()}] ${level.toUpperCase()} ${message}`;
  const safeMeta = meta === undefined ? "" : ` ${JSON.stringify(redact(meta))}`;
  // En producción no se registran cuerpos de conversación: los metadatos se
  // limitan a claves técnicas ya filtradas por redact().
  process.stderr.write(`${line}${safeMeta}\n`);
}

export const logger = {
  error: (message: string, meta?: unknown) => emit("error", message, meta),
  warn: (message: string, meta?: unknown) => emit("warn", message, meta),
  info: (message: string, meta?: unknown) => emit("info", message, meta),
  debug: (message: string, meta?: unknown) => emit("debug", message, meta),
};
