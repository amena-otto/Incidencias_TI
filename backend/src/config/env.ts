import { z } from "zod";

/**
 * Configuración centralizada. Nunca se imprime el valor de DATABASE_URL ni
 * cualquier otra variable declarada como secreta.
 */
const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(3001),
  DATABASE_URL: z.string().min(1).optional(),
  FRONTEND_ORIGIN: z.string().url().default("http://localhost:5173"),
  // Número de proxies de confianza. 0 en local; 1 detrás de un único reverse proxy TLS.
  TRUST_PROXY: z.coerce.number().int().min(0).max(2).default(0),
  SESSION_TTL_HOURS: z.coerce.number().int().min(1).max(168).default(8),
  CONTEXT_WINDOW_MINUTES: z.coerce.number().int().min(5).max(10080).default(90),
  BCRYPT_ROUNDS: z.coerce.number().int().min(10).max(15).default(12),
  MAX_UPLOAD_MB: z.coerce.number().int().min(1).max(25).default(5),
  LOG_LEVEL: z.enum(["error", "warn", "info", "debug"]).default("info"),
  GOOGLE_CLIENT_ID: z.string().optional(),
  GOOGLE_CLIENT_SECRET: z.string().optional(),
  GOOGLE_REDIRECT_URI: z.string().url().optional(),
  GOOGLE_DRIVE_FOLDER_ID: z.string().optional(),
  // Listas separadas por coma o salto de línea; complementan el catálogo de remitentes.
  TI_STAFF_ALIASES: z.string().optional(),
  OTHER_AREA_ALIASES: z.string().optional(),
});

const parsed = schema.safeParse(process.env);

if (!parsed.success) {
  // Sólo se muestran los nombres de las variables inválidas, nunca sus valores.
  const fields = parsed.error.issues.map((issue) => issue.path.join(".")).join(", ");
  throw new Error(`Variables de entorno inválidas: ${fields}`);
}

export const env = parsed.data;

export function requireDatabaseUrl(): string {
  if (!env.DATABASE_URL) {
    throw new Error("Falta DATABASE_URL. Configura la cadena de conexión de Neon en el backend.");
  }
  return env.DATABASE_URL;
}

export const isProduction = env.NODE_ENV === "production";
export const isTest = env.NODE_ENV === "test";
export const timezone = "America/Lima";
