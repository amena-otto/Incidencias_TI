import type { NextFunction, Request, RequestHandler, Response } from "express";
import { ZodError } from "zod";
import { isProduction } from "../config/env.js";
import { logger } from "./logger.js";

export class AppError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = "AppError";
  }
}

export const errors = {
  badRequest: (message: string, details?: unknown) => new AppError(400, "VALIDATION_ERROR", message, details),
  unauthorized: (message = "Se requiere iniciar sesión") => new AppError(401, "UNAUTHORIZED", message),
  forbidden: (message = "No tienes permisos para esta operación") => new AppError(403, "FORBIDDEN", message),
  notFound: (message = "Recurso no encontrado") => new AppError(404, "NOT_FOUND", message),
  conflict: (message: string, details?: unknown) => new AppError(409, "CONFLICT", message, details),
  gone: (message: string) => new AppError(410, "EXPIRED", message),
  tooMany: (message = "Demasiadas solicitudes. Intenta nuevamente en unos minutos") => new AppError(429, "RATE_LIMITED", message),
  unavailable: (message: string) => new AppError(503, "SERVICE_UNAVAILABLE", message),
};

/** Envuelve controladores asíncronos para que los rechazos lleguen al manejador global. */
export function asyncHandler(handler: (req: Request, res: Response, next: NextFunction) => unknown): RequestHandler {
  return (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
}

export function ok<T>(res: Response, data: T, meta?: Record<string, unknown>, status = 200): Response {
  return res.status(status).json({ ok: true, data, ...(meta ? { meta } : {}) });
}

export function notFoundHandler(_req: Request, _res: Response, next: NextFunction): void {
  next(errors.notFound("La ruta solicitada no existe"));
}

export function errorHandler(error: unknown, _req: Request, res: Response, _next: NextFunction): void {
  if (res.headersSent) return;

  if (error instanceof ZodError) {
    res.status(400).json({
      ok: false,
      error: { code: "VALIDATION_ERROR", message: "La solicitud contiene datos inválidos", details: error.flatten() },
    });
    return;
  }

  if (error instanceof AppError) {
    res.status(error.status).json({
      ok: false,
      error: { code: error.code, message: error.message, ...(error.details ? { details: error.details } : {}) },
    });
    return;
  }

  const maybeError = (error && typeof error === "object" ? error : {}) as { name?: string; code?: string; status?: number; message?: string };
  if (maybeError.name === "MulterError") {
    const tooLarge = maybeError.code === "LIMIT_FILE_SIZE";
    res.status(400).json({
      ok: false,
      error: {
        code: "UPLOAD_ERROR",
        message: tooLarge ? "El archivo supera el tamaño permitido" : "No se pudo procesar el archivo",
      },
    });
    return;
  }
  const isJsonSyntaxError = error instanceof SyntaxError && "body" in error;
  if (isJsonSyntaxError) {
    res.status(400).json({ ok: false, error: { code: "INVALID_JSON", message: "El cuerpo de la solicitud no es JSON válido" } });
    return;
  }

  logger.error("Error no controlado", { name: maybeError?.name, code: maybeError?.code, message: maybeError?.message });
  res.status(500).json({
    ok: false,
    error: {
      code: "INTERNAL_ERROR",
      message: isProduction
        ? "Ocurrió un error interno. No se exponen detalles en producción."
        : "Ocurrió un error interno. Revisa los logs del servidor.",
    },
  });
}
