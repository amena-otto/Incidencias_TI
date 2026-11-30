import { Router } from "express";
import { sql } from "drizzle-orm";
import { db } from "../db/client.js";
import { asyncHandler, ok } from "../lib/http.js";
import { env } from "../config/env.js";
import { logger } from "../lib/logger.js";

const r = Router();

r.get("/", asyncHandler(async (_req, res) => {
  const started = Date.now();
  try {
    await db.execute(sql`select 1`);
    return ok(res, {
      status: "ok",
      database: { connected: true, latencyMs: Date.now() - started },
      uptimeSeconds: Math.round(process.uptime()),
      environment: env.NODE_ENV,
      timezone: "America/Lima",
    });
  } catch (error) {
    logger.error("Health check: base de datos no disponible", { message: error instanceof Error ? error.message : "desconocido" });
    return res.status(503).json({
      ok: false,
      error: { code: "DATABASE_UNAVAILABLE", message: "La conexión con PostgreSQL no está disponible" },
      data: { status: "error", database: { connected: false, latencyMs: Date.now() - started } },
    });
  }
}));

export default r;
