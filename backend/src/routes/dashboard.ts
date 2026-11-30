import { Router } from "express";
import { and, countDistinct, eq, gte, lte, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db/client.js";
import { imports as chatImports, incidents } from "../db/schema.js";
import { asyncHandler, errors, ok } from "../lib/http.js";
import { dateStringSchema, limaDateTime, uuidSchema } from "../lib/validation.js";
import { requirePermission } from "../auth/middleware.js";
import { limaDateOnly } from "../lib/validation.js";

const r = Router();

const filterSchema = z.object({
  from: dateStringSchema.optional(),
  to: dateStringSchema.optional(),
  categoryId: uuidSchema.optional(),
  requestType: z.enum(["ti", "asistencia", "operaciones", "infraestructura", "seguridad", "otros"]).optional(),
  status: z.enum(["pendiente", "en_atencion", "resuelto", "cerrado", "descartado"]).optional(),
});

function bucketKey(date: string, granularity: "daily" | "weekly" | "monthly"): string {
  const parsed = new Date(`${date}T12:00:00Z`);
  if (granularity === "monthly") return date.slice(0, 7);
  if (granularity === "weekly") {
    const day = parsed.getUTCDay();
    parsed.setUTCDate(parsed.getUTCDate() - ((day + 6) % 7));
    return parsed.toISOString().slice(0, 10);
  }
  return date;
}

r.get("/", requirePermission("incidents:read"), asyncHandler(async (req, res) => {
  const parsed = filterSchema.safeParse(req.query);
  if (!parsed.success) throw errors.badRequest("Filtros inválidos", parsed.error.flatten());
  const filters = parsed.data;

  const where = [
    ...(filters.from ? [gte(incidents.incidentDate, limaDateTime(filters.from, "00:00"))] : []),
    ...(filters.to ? [lte(incidents.incidentDate, limaDateTime(filters.to, "23:59"))] : []),
    ...(filters.categoryId ? [eq(incidents.categoryId, filters.categoryId)] : []),
    ...(filters.requestType ? [eq(incidents.requestType, filters.requestType)] : []),
    ...(filters.status ? [eq(incidents.status, filters.status)] : []),
  ];
  const condition = where.length ? and(...where) : undefined;

  const [totals, byStatus, byCategory, byType, daily, teachersIdentified, importCount] = await Promise.all([
    db.select({
      total: sql<number>`count(*)::int`,
      pendiente: sql<number>`count(*) filter (where ${incidents.status} = 'pendiente')::int`,
      enAtencion: sql<number>`count(*) filter (where ${incidents.status} = 'en_atencion')::int`,
      resuelto: sql<number>`count(*) filter (where ${incidents.status} = 'resuelto')::int`,
      cerrado: sql<number>`count(*) filter (where ${incidents.status} = 'cerrado')::int`,
      descartado: sql<number>`count(*) filter (where ${incidents.status} = 'descartado')::int`,
    }).from(incidents).where(condition),
    db.select({ label: incidents.status, value: sql<number>`count(*)::int` }).from(incidents).where(condition).groupBy(incidents.status),
    db.select({ label: incidents.categoryLabel, value: sql<number>`count(*)::int` }).from(incidents).where(condition).groupBy(incidents.categoryLabel).orderBy(sql`count(*) desc`),
    db.select({ label: incidents.requestType, value: sql<number>`count(*)::int` }).from(incidents).where(condition).groupBy(incidents.requestType),
    db.select({
      date: sql<string>`to_char(${incidents.incidentDate} at time zone 'America/Lima', 'YYYY-MM-DD')`,
      value: sql<number>`count(*)::int`,
    }).from(incidents).where(condition).groupBy(sql`1`).orderBy(sql`1`),
    db.select({ value: countDistinct(incidents.teacherId) }).from(incidents).where(condition),
    db.select({ value: sql<number>`count(*)::int` }).from(chatImports),
  ]);

  const summary = totals[0] ?? { total: 0, pendiente: 0, enAtencion: 0, resuelto: 0, cerrado: 0, descartado: 0 };
  const resolved = summary.resuelto + summary.cerrado;
  const series = (granularity: "daily" | "weekly" | "monthly") => {
    const map = new Map<string, number>();
    for (const row of daily) {
      const key = bucketKey(row.date, granularity);
      map.set(key, (map.get(key) ?? 0) + row.value);
    }
    return [...map.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([label, value]) => ({ label, value }));
  };

  let previous = 0;
  if (filters.from && filters.to) {
    const start = new Date(`${filters.from}T12:00:00Z`);
    const end = new Date(`${filters.to}T12:00:00Z`);
    const days = Math.max(1, Math.round((end.getTime() - start.getTime()) / 86_400_000) + 1);
    const priorFrom = new Date(start.getTime() - days * 86_400_000).toISOString().slice(0, 10);
    const priorTo = new Date(start.getTime() - 86_400_000).toISOString().slice(0, 10);
    const priorCondition = and(
      gte(incidents.incidentDate, limaDateOnly(priorFrom)),
      lte(incidents.incidentDate, limaDateOnly(priorTo)),
    );
    const [row] = await db.select({ value: sql<number>`count(*)::int` })
      .from(incidents)
      .where(priorCondition);
    previous = row?.value ?? 0;
  }

  return ok(res, {
    period: { from: filters.from ?? null, to: filters.to ?? null },
    indicators: {
      total: summary.total,
      pendientes: summary.pendiente,
      enAtencion: summary.enAtencion,
      resueltos: summary.resuelto,
      cerrados: summary.cerrado,
      descartados: summary.descartado,
      resolutionRate: summary.total ? Number(((resolved / summary.total) * 100).toFixed(1)) : 0,
      teachersIdentified: teachersIdentified[0]?.value ?? 0,
      totalImports: importCount[0]?.value ?? 0,
    },
    charts: {
      byCategory: byCategory,
      byStatus: byStatus,
      byRequestType: byType,
      daily: series("daily"),
      weekly: series("weekly"),
      monthly: series("monthly"),
      topCategories: byCategory.slice(0, 5),
      comparison: { current: summary.total, previous, delta: summary.total - previous },
    },
    formulas: {
      resolutionRate: "(resueltos + cerrados) / total de incidencias del periodo × 100",
      total: "COUNT(*) sobre incidencias filtradas",
      teachersIdentified: "COUNT(DISTINCT teacher_id) sobre incidencias filtradas",
      totalImports: "COUNT(*) en chat_imports (sin filtro de incidencias)",
      trends: "Agrupación por fecha local de America/Lima; sin tiempos de atención estimados",
    },
  });
}));

export default r;
