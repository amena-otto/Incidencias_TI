import { Router } from "express";
import { and, asc, desc, eq, gte, like, lte, or, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db/client.js";
import {
  categories, incidentHistory, incidentMessages, incidentResponses, incidents, profiles, teachers,
} from "../db/schema.js";
import type { IncidentStatus } from "../db/schema.types.js";
import { asyncHandler, errors, ok } from "../lib/http.js";
import { dateStringSchema, limaDateTime, paginationSchema, uuidSchema } from "../lib/validation.js";
import { audit, requireAuth, requirePermission } from "../auth/middleware.js";
import { commitImport } from "../services/import-service.js";

const r = Router();
r.use(requireAuth);

const allowedTransitions: Record<IncidentStatus, IncidentStatus[]> = {
  pendiente: ["en_atencion", "resuelto", "descartado"],
  en_atencion: ["pendiente", "resuelto", "cerrado", "descartado"],
  resuelto: ["en_atencion", "cerrado"],
  cerrado: [],
  descartado: ["pendiente"],
};

const listSchema = paginationSchema().extend({
  from: dateStringSchema.optional(),
  to: dateStringSchema.optional(),
  status: z.enum(["pendiente", "en_atencion", "resuelto", "cerrado", "descartado"]).optional(),
  requestType: z.enum(["ti", "asistencia", "operaciones", "infraestructura", "seguridad", "otros"]).optional(),
  categoryId: uuidSchema.optional(),
  teacherId: uuidSchema.optional(),
  assignedTo: uuidSchema.optional(),
  search: z.string().trim().max(120).optional(),
});

r.post("/bulk", requirePermission("import"), asyncHandler(async (req, res) => {
  // Alias controlado: no permite guardar registros sin el flujo de previsualización.
  const parsed = z.object({
    token: z.string().min(20),
    rows: z.array(z.object({
      candidateId: z.string().min(10),
      selected: z.boolean(),
      categoryLabel: z.string().optional(),
      contextualization: z.string().optional(),
      teacherId: z.string().uuid().nullable().optional(),
    })).min(1).max(500),
  }).safeParse(req.body);
  if (!parsed.success) throw errors.badRequest("Datos inválidos", parsed.error.flatten());
  const result = await commitImport(parsed.data.token, parsed.data.rows, req.user!.id);
  await audit(req, "bulk_import_alias", "imports", result.importId ?? undefined, { saved: result.saved });
  return ok(res, { message: "Importación confirmada mediante /api/incidents/bulk", ...result }, undefined, 201);
}));

r.get("/", requirePermission("incidents:read"), asyncHandler(async (req, res) => {
  const query = listSchema.safeParse(req.query);
  if (!query.success) throw errors.badRequest("Filtros inválidos", query.error.flatten());
  const q = query.data;
  const filters = [];
  if (q.from) filters.push(gte(incidents.incidentDate, limaDateTime(q.from, "00:00")));
  if (q.to) filters.push(lte(incidents.incidentDate, limaDateTime(q.to, "23:59")));
  if (q.status) filters.push(eq(incidents.status, q.status));
  if (q.requestType) filters.push(eq(incidents.requestType, q.requestType));
  if (q.categoryId) filters.push(eq(incidents.categoryId, q.categoryId));
  if (q.teacherId) filters.push(eq(incidents.teacherId, q.teacherId));
  if (q.assignedTo) filters.push(eq(incidents.assignedTo, q.assignedTo));
  if (q.search) {
    const pattern = `%${q.search}%`;
    filters.push(or(like(incidents.requesterName, pattern), like(incidents.originalMessage, pattern), like(incidents.contextualization ?? incidents.originalMessage, pattern)));
  }
  const where = filters.length ? and(...filters) : undefined;
  const [[countRow], items] = await Promise.all([
    db.select({ total: sql<number>`count(*)::int` }).from(incidents).where(where),
    db.select({
      id: incidents.id, incidentDate: incidents.incidentDate, incidentTime: incidents.incidentTime,
      requesterName: incidents.requesterName, originalMessage: incidents.originalMessage,
      categoryLabel: incidents.categoryLabel, requestType: incidents.requestType,
      status: incidents.status, contextualization: incidents.contextualization,
      confidenceLevel: incidents.confidenceLevel, possibleDuplicate: incidents.normalizedMessage,
      teacherName: teachers.fullName, assignedName: profiles.fullName, createdAt: incidents.createdAt,
    }).from(incidents)
      .leftJoin(teachers, eq(incidents.teacherId, teachers.id))
      .leftJoin(profiles, eq(incidents.assignedTo, profiles.id))
      .where(where)
      .orderBy(q.sortBy === "date" ? (q.sortDir === "asc" ? asc(incidents.incidentDate) : desc(incidents.incidentDate))
        : q.sortBy === "requester" ? asc(incidents.requesterName)
          : q.sortBy === "category" ? asc(incidents.categoryLabel)
            : q.sortBy === "status" ? asc(incidents.status) : desc(incidents.createdAt))
      .limit(q.limit).offset((q.page - 1) * q.limit),
  ]);
  return ok(res, items, { page: q.page, limit: q.limit, total: countRow.total, totalPages: Math.ceil(countRow.total / q.limit) });
}));

r.get("/filters", requirePermission("incidents:read"), asyncHandler(async (_req, res) => {
  const [categoryRows, teacherRows, profileRows] = await Promise.all([
    db.select({ id: categories.id, name: categories.name }).from(categories).where(eq(categories.active, true)).orderBy(asc(categories.name)),
    db.select({ id: teachers.id, fullName: teachers.fullName }).from(teachers).where(eq(teachers.active, true)).orderBy(asc(teachers.fullName)),
    db.select({ id: profiles.id, fullName: profiles.fullName }).from(profiles).where(eq(profiles.active, true)).orderBy(asc(profiles.fullName)),
  ]);
  return ok(res, {
    categories: categoryRows,
    teachers: teacherRows,
    responsibles: profileRows,
    statuses: ["pendiente", "en_atencion", "resuelto", "cerrado", "descartado"],
    requestTypes: ["ti", "asistencia", "operaciones", "infraestructura", "seguridad", "otros"],
  });
}));

r.get("/:id", requirePermission("incidents:read"), asyncHandler(async (req, res) => {
  const id = uuidSchema.parse(req.params.id);
  const [incident] = await db.select().from(incidents).where(eq(incidents.id, id)).limit(1);
  if (!incident) throw errors.notFound("Incidencia no encontrada");
  const [messages, responses, history] = await Promise.all([
    db.select().from(incidentMessages).where(eq(incidentMessages.incidentId, id)).orderBy(asc(incidentMessages.position)),
    db.select().from(incidentResponses).where(eq(incidentResponses.incidentId, id)).orderBy(asc(incidentResponses.createdAt)),
    db.select({ id: incidentHistory.id, action: incidentHistory.action, previousValue: incidentHistory.previousValue, newValue: incidentHistory.newValue, notes: incidentHistory.notes, createdAt: incidentHistory.createdAt, actor: profiles.fullName })
      .from(incidentHistory).leftJoin(profiles, eq(incidentHistory.actorId, profiles.id))
      .where(eq(incidentHistory.incidentId, id)).orderBy(asc(incidentHistory.createdAt)),
  ]);
  return ok(res, { ...incident, messages, responses, history });
}));

const updateSchema = z.object({
  status: z.enum(["pendiente", "en_atencion", "resuelto", "cerrado", "descartado"]).optional(),
  assignedTo: z.string().uuid().nullable().optional(),
  solution: z.string().trim().max(4000).optional(),
});

r.patch("/:id", requirePermission("incidents:write"), asyncHandler(async (req, res) => {
  const id = uuidSchema.parse(req.params.id);
  const parsed = updateSchema.safeParse(req.body);
  if (!parsed.success) throw errors.badRequest("Datos inválidos", parsed.error.flatten());
  const [current] = await db.select().from(incidents).where(eq(incidents.id, id)).limit(1);
  if (!current) throw errors.notFound("Incidencia no encontrada");

  const nextStatus = parsed.data.status;
  if (nextStatus && !allowedTransitions[current.status].includes(nextStatus)) {
    throw errors.badRequest(`Transición no permitida: ${current.status} → ${nextStatus}`);
  }
  const solution = parsed.data.solution ?? (nextStatus === "resuelto" ? current.solution : undefined);
  if (nextStatus === "resuelto" && (!solution || solution.length < 5)) {
    throw errors.badRequest("Para marcar como resuelto se requiere registrar una solución de al menos 5 caracteres");
  }

  const [updated] = await db.update(incidents).set({
    ...(nextStatus ? { status: nextStatus } : {}),
    ...(parsed.data.assignedTo !== undefined ? { assignedTo: parsed.data.assignedTo } : {}),
    ...(solution ? { solution } : {}),
    ...(nextStatus === "resuelto" ? { resolvedAt: new Date() } : {}),
    updatedAt: new Date(),
  }).where(eq(incidents.id, id)).returning();

  await db.insert(incidentHistory).values({
    incidentId: id,
    actorId: req.user!.id,
    action: "incidencia_actualizada",
    previousValue: { status: current.status, assignedTo: current.assignedTo, solution: current.solution },
    newValue: { status: updated.status, assignedTo: updated.assignedTo, solution: updated.solution },
    notes: "Cambio registrado desde la gestión de incidencias.",
  });
  await audit(req, "incident_updated", "incidents", id, { from: current.status, to: updated.status });
  return ok(res, updated);
}));

r.post("/:id/responses", requirePermission("incidents:write"), asyncHandler(async (req, res) => {
  const incidentId = uuidSchema.parse(req.params.id);
  const parsed = z.object({ text: z.string().trim().min(2).max(4000), type: z.enum(["respuesta", "seguimiento", "confirmacion"]).default("respuesta") }).safeParse(req.body);
  if (!parsed.success) throw errors.badRequest("Respuesta inválida", parsed.error.flatten());
  const [incident] = await db.select().from(incidents).where(eq(incidents.id, incidentId)).limit(1);
  if (!incident) throw errors.notFound("Incidencia no encontrada");

  const saved = await db.transaction(async (tx) => {
    const now = new Date();
    const [message] = await tx.insert(incidentMessages).values({
      incidentId, senderName: req.user!.fullName, messageText: parsed.data.text,
      messageDate: now, messageTime: new Intl.DateTimeFormat("en-GB", { timeZone: "America/Lima", hour: "2-digit", minute: "2-digit" }).format(now),
      type: parsed.data.type, isStaff: true,
    }).returning();
    const [response] = await tx.insert(incidentResponses).values({
      incidentId, messageId: message.id, responderName: req.user!.fullName,
      responseText: parsed.data.text, responseDate: now,
      responseTime: new Intl.DateTimeFormat("en-GB", { timeZone: "America/Lima", hour: "2-digit", minute: "2-digit" }).format(now),
      associationConfidence: "alta", isUncertain: false,
    }).returning();
    await tx.insert(incidentHistory).values({ incidentId, actorId: req.user!.id, action: "respuesta_registrada", newValue: { type: parsed.data.type } });
    return response;
  });
  await audit(req, "incident_response_created", "incidents", incidentId);
  return ok(res, saved, undefined, 201);
}));

export default r;
