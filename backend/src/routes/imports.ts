import { Router } from "express";
import multer from "multer";
import { z } from "zod";
import { env } from "../config/env.js";
import { asyncHandler, errors, ok } from "../lib/http.js";
import { audit, requirePermission } from "../auth/middleware.js";
import { commitImport, createImportPreview, type CommitRow } from "../services/import-service.js";

const r = Router();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: env.MAX_UPLOAD_MB * 1024 * 1024 },
  fileFilter: (_req, file, callback) => {
    const allowed = /\.(txt|text)$/i.test(file.originalname)
      && ["text/plain", "application/octet-stream", "text/x-log"].includes(file.mimetype);
    callback(null, allowed);
  },
});

const commitSchema = z.object({
  token: z.string().min(20),
  rows: z.array(z.object({
    candidateId: z.string().min(10),
    selected: z.boolean(),
    categoryLabel: z.string().min(1).max(120).optional(),
    contextualization: z.string().max(4000).optional(),
    teacherId: z.string().uuid().nullable().optional(),
  })).min(1).max(500),
});

r.use(requirePermission("import"));

r.post("/preview", upload.single("file"), asyncHandler(async (req, res) => {
  const text = req.file?.buffer.toString("utf8") ?? String(req.body.text ?? "");
  if (!text.trim()) throw errors.badRequest("Carga un TXT o pega una conversación");
  if (text.length > env.MAX_UPLOAD_MB * 1024 * 1024) throw errors.badRequest("La conversación supera el tamaño permitido");

  const preview = await createImportPreview({
    text,
    sourceName: req.file?.originalname ?? "Texto pegado",
    channel: req.file ? "whatsapp_txt" : "texto_pegado",
    conversationKey: typeof req.body.conversationKey === "string" ? req.body.conversationKey.slice(0, 255) : undefined,
  });
  await audit(req, "import_previewed", "imports", undefined, { totalMessages: preview.totalMessages, detected: preview.stats.detected });
  return ok(res, preview);
}));

r.post("/commit", asyncHandler(async (req, res) => {
  const parsed = commitSchema.safeParse(req.body);
  if (!parsed.success) throw errors.badRequest("Datos de importación inválidos", parsed.error.flatten());
  const rows: CommitRow[] = parsed.data.rows;
  const result = await commitImport(parsed.data.token, rows, req.user?.id);
  await audit(req, "import_committed", "imports", result.importId ?? undefined, {
    saved: result.saved, duplicates: result.duplicateMessages, confirmed: result.confirmed,
  });
  return ok(res, { message: "Importación confirmada", ...result }, undefined, 201);
}));

export default r;
