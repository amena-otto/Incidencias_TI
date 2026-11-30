import { createHash } from "node:crypto";
import { z } from "zod";
import { AppError } from "./http.js";

export const dateStringSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "La fecha debe tener formato YYYY-MM-DD").refine((value) => {
  const [year, month, day] = value.split("-").map(Number);
  const candidate = new Date(Date.UTC(year, month - 1, day));
  return candidate.getUTCFullYear() === year && candidate.getUTCMonth() === month - 1 && candidate.getUTCDate() === day;
}, "La fecha no existe en el calendario");

export const timeStringSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "La hora debe tener formato HH:mm (24 horas)");

export const uuidSchema = z.string().uuid();

export const boundedText = (max: number) => z.string()
  .transform((value) => value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").trim())
  .pipe(z.string().min(1).max(max));

/**
 * Convierte fecha y hora "pared" de America/Lima a un instante UTC válido.
 * Perú no aplica horario de verano, por lo que el desplazamiento es -05:00.
 */
export function limaDateTime(dateString: string, time = "12:00"): Date {
  if (!dateStringSchema.safeParse(dateString).success) throw new AppError(400, "VALIDATION_ERROR", "Fecha inválida");
  if (!timeStringSchema.safeParse(time).success) throw new AppError(400, "VALIDATION_ERROR", "Hora inválida");
  const [year, month, day] = dateString.split("-").map(Number);
  const [hour, minute] = time.split(":").map(Number);
  const wallClock = Date.UTC(year, month - 1, day, hour, minute, 0);
  return new Date(wallClock + 5 * 60 * 60 * 1000);
}

export function limaDateOnly(dateString: string): Date {
  return limaDateTime(dateString, "12:00");
}

export function sha256(...parts: Array<string | number | null | undefined>): string {
  return createHash("sha256").update(parts.map((part) => part ?? "").join("|")).digest("hex");
}

export function paginationSchema(defaultLimit = 25, maxLimit = 200) {
  return z.object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(maxLimit).default(defaultLimit),
    sortBy: z.enum(["date", "requester", "category", "status", "createdAt"]).default("date"),
    sortDir: z.enum(["asc", "desc"]).default("desc"),
  });
}

export const reportRangeSchema = z.object({
  from: dateStringSchema,
  to: dateStringSchema,
}).refine(({ from, to }) => from <= to, { message: "La fecha 'desde' no puede ser posterior a 'hasta'", path: ["from"] });

export function sanitizeFilename(value: string): string {
  const safe = value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9._-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .replace(/_{2,}/g, "_")
    .slice(0, 100)
    .replace(/_+$/g, "");
  return safe || "reporte";
}
