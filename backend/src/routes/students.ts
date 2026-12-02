import { Router } from "express";
import { and, asc, count, eq, like, ne, or } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db/client.js";
import { students } from "../db/schema.js";
import { asyncHandler, errors, ok } from "../lib/http.js";
import { normalize } from "../lib/text.js";
import { boundedText, uuidSchema } from "../lib/validation.js";
import { offsetFor, pagerSchema, pageInfo } from "../lib/pagination.js";
import { audit, requireAuth, requirePermission } from "../auth/middleware.js";

const r = Router();

const createSchema = z.object({
  fullName: boundedText(180),
  email: z.string().trim().email().max(254).optional(),
  code: z.string().trim().max(40).optional(),
});

const updateSchema = z.object({
  fullName: boundedText(180).optional(),
  email: z.string().trim().email().max(254).nullable().optional(),
  code: z.string().trim().max(40).nullable().optional(),
  active: z.boolean().optional(),
});

r.use(requireAuth);

r.get("/", requirePermission("students:read"), asyncHandler(async (req, res) => {
  const search = String(req.query.search ?? "").trim();
  const active = req.query.active === undefined ? undefined : req.query.active === "true";
  const filters = [];
  if (search) {
    const term = `%${normalize(search)}%`;
    filters.push(or(
      like(students.normalizedName, term),
      like(students.code, term),
      like(students.email, term),
    ));
  }
  if (active !== undefined) filters.push(eq(students.active, active));
  const pager = pagerSchema.parse(req.query);
  const where = filters.length ? and(...filters) : undefined;
  const paged = pager.page !== undefined || pager.limit !== undefined;
  const [rows, totalRows] = await Promise.all([
    db.select().from(students).where(where).orderBy(asc(students.fullName))
      .limit(paged ? (pager.limit ?? 10) : 500).offset(paged ? offsetFor(pager) : 0),
    paged ? db.select({ value: count() }).from(students).where(where) : Promise.resolve([{ value: 0 }]),
  ]);
  const meta = paged ? pageInfo(pager, Number(totalRows[0]?.value ?? 0)) : undefined;
  return ok(res, rows, meta);
}));

r.get("/:id", requirePermission("students:read"), asyncHandler(async (req, res) => {
  const id = uuidSchema.parse(req.params.id);
  const [student] = await db.select().from(students).where(eq(students.id, id)).limit(1);
  if (!student) throw errors.notFound("Estudiante no encontrado");
  return ok(res, student);
}));

r.post("/", requirePermission("students:write"), asyncHandler(async (req, res) => {
  const parsed = createSchema.safeParse(req.body);
  if (!parsed.success) throw errors.badRequest("Datos de estudiante inválidos", parsed.error.flatten());
  const { fullName, email, code } = parsed.data;
  const [created] = await db.insert(students).values({
    fullName,
    normalizedName: normalize(fullName),
    email: email?.toLocaleLowerCase("es") ?? null,
    code: code || null,
  }).onConflictDoNothing({ target: students.code }).returning();
  if (!created) throw errors.conflict("El código de estudiante ya está registrado");
  await audit(req, "student_created", "students", created.id, { hasEmail: Boolean(email), hasCode: Boolean(code) });
  return ok(res, created, undefined, 201);
}));

r.patch("/:id", requirePermission("students:write"), asyncHandler(async (req, res) => {
  const id = uuidSchema.parse(req.params.id);
  const parsed = updateSchema.safeParse(req.body);
  if (!parsed.success) throw errors.badRequest("Datos de estudiante inválidos", parsed.error.flatten());
  const data = parsed.data;
  if (data.code) {
    const [duplicate] = await db.select({ id: students.id }).from(students)
      .where(and(eq(students.code, data.code), ne(students.id, id))).limit(1);
    if (duplicate) throw errors.conflict("El código de estudiante ya está registrado");
  }
  const [updated] = await db.update(students).set({
    ...(data.fullName ? { fullName: data.fullName, normalizedName: normalize(data.fullName) } : {}),
    ...(data.email !== undefined ? { email: data.email?.toLocaleLowerCase("es") ?? null } : {}),
    ...(data.code !== undefined ? { code: data.code || null } : {}),
    ...(data.active !== undefined ? { active: data.active } : {}),
    updatedAt: new Date(),
  }).where(eq(students.id, id)).returning();
  if (!updated) throw errors.notFound("Estudiante no encontrado");
  await audit(req, "student_updated", "students", id, { fields: Object.keys(data) });
  return ok(res, updated);
}));

export default r;
