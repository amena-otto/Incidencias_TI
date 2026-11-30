import { Router } from "express";
import { env } from "../config/env.js";
import { errors, ok } from "../lib/http.js";
import { requireAuth, requirePermission } from "../auth/middleware.js";

const r = Router();
const configured = Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET && env.GOOGLE_REDIRECT_URI);

/** Integración opcional: nunca simula una subida exitosa sin credenciales OAuth. */
r.get("/status", requireAuth, (_req, res) => ok(res, {
  configured,
  enabled: false,
  reason: configured
    ? "El flujo OAuth de Google Drive está preparado pero aún no habilitado para esta versión."
    : "Faltan GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET o GOOGLE_REDIRECT_URI.",
  downloadAlwaysAvailable: true,
}));

r.post("/upload", requirePermission("reports:read"), (_req, _res, next) => {
  next(errors.unavailable("Google Drive no está habilitado en esta versión. Descarga el Excel localmente."));
});

export default r;
