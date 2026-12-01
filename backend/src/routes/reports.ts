import { Router } from "express";
import ExcelJS, { type Worksheet } from "exceljs";
import { and, asc, eq, gte, lte } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db/client.js";
import { categories, incidents, teachers } from "../db/schema.js";
import { asyncHandler, errors, ok } from "../lib/http.js";
import { audit, requirePermission } from "../auth/middleware.js";
import { dateStringSchema, limaDateTime, sanitizeFilename, uuidSchema } from "../lib/validation.js";

const r = Router();

const NAVY = "FF172D46";
const BLUE = "FF176B98";
const LIGHT = "FFE8F1F7";
const GREEN = "FF2E7D5B";
const ORANGE = "FFD98324";
const RED = "FFB42318";
const WHITE = "FFFFFFFF";
const MUTED = "FF667788";

/** Las seis columnas del formato institucional, en el orden exacto solicitado. */
const COLUMNS = ["Fecha", "Hora", "Docente", "Mensaje", "Categoría", "Contextualización"] as const;

function headerStyle(sheet: Worksheet, rowNumber: number, count: number): void {
  const row = sheet.getRow(rowNumber);
  row.eachCell({ includeEmpty: true }, (cell, column) => {
    if (column > count) return;
    cell.font = { bold: true, color: { argb: WHITE }, size: 11 };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: NAVY } };
    cell.alignment = { vertical: "middle", wrapText: true };
  });
  row.height = 24;
}

/** Quita el prefijo de grupo («TI · », «Asistencia · », …) sin tocar el nombre. */
export function displayCategory(value: string): string {
  const parts = value.split("·");
  return (parts.length > 1 ? parts.slice(1).join("·") : value).trim();
}

const peruDate = new Intl.DateTimeFormat("es-PE", {
  timeZone: "America/Lima", day: "2-digit", month: "2-digit", year: "numeric",
});
const peruDateTime = new Intl.DateTimeFormat("es-PE", {
  timeZone: "America/Lima", day: "2-digit", month: "2-digit", year: "numeric",
  hour: "2-digit", minute: "2-digit",
});

function statusColor(status: string): string {
  if (status === "resuelto" || status === "cerrado") return GREEN;
  if (status === "pendiente") return ORANGE;
  if (status === "descartado") return RED;
  return BLUE;
}

/** Convierte una fecha ISO (yyyy-mm-dd) al formato peruano dd/mm/yyyy. */
function peruDay(value: string): string {
  return peruDate.format(new Date(`${value}T12:00:00Z`));
}

const filterSchema = z.object({
  from: dateStringSchema,
  to: dateStringSchema,
  categoryId: uuidSchema.optional(),
  status: z.enum(["pendiente", "en_atencion", "resuelto", "cerrado", "descartado"]).optional(),
  requestType: z.enum(["ti", "asistencia", "operaciones", "infraestructura", "seguridad", "otros"]).optional(),
  teacherId: uuidSchema.optional(),
}).refine(({ from, to }) => from <= to, { message: "Rango de fechas inválido", path: ["from"] });

r.get("/xlsx", requirePermission("reports:read"), asyncHandler(async (req, res) => {
  const defaults = { from: new Date().toISOString().slice(0, 10), to: new Date().toISOString().slice(0, 10) };
  const parsed = filterSchema.safeParse({ ...defaults, ...req.query });
  if (!parsed.success) throw errors.badRequest("Parámetros de reporte inválidos", parsed.error.flatten());
  const q = parsed.data;

  const filters = [gte(incidents.incidentDate, limaDateTime(q.from, "00:00")), lte(incidents.incidentDate, limaDateTime(q.to, "23:59"))];
  if (q.categoryId) filters.push(eq(incidents.categoryId, q.categoryId));
  if (q.status) filters.push(eq(incidents.status, q.status));
  if (q.requestType) filters.push(eq(incidents.requestType, q.requestType));
  if (q.teacherId) filters.push(eq(incidents.teacherId, q.teacherId));
  const where = and(...filters);

  const [rows, filterLabels] = await Promise.all([
    db.select({
      incidentDate: incidents.incidentDate, incidentTime: incidents.incidentTime,
      requesterName: incidents.requesterName, originalMessage: incidents.originalMessage,
      categoryLabel: incidents.categoryLabel, contextualization: incidents.contextualization,
      status: incidents.status, teacherName: teachers.fullName,
    }).from(incidents)
      .leftJoin(teachers, eq(incidents.teacherId, teachers.id))
      .where(where).orderBy(asc(incidents.incidentDate), asc(incidents.incidentTime)),
    (async () => {
      const [category] = q.categoryId
        ? await db.select({ name: categories.name }).from(categories).where(eq(categories.id, q.categoryId)).limit(1)
        : [];
      const [teacher] = q.teacherId
        ? await db.select({ fullName: teachers.fullName }).from(teachers).where(eq(teachers.id, q.teacherId)).limit(1)
        : [];
      return { category: category?.name ?? null, teacher: teacher?.fullName ?? null };
    })(),
  ]);

  const countBy = (key: (row: (typeof rows)[number]) => string) => {
    const map = new Map<string, number>();
    for (const row of rows) map.set(key(row), (map.get(key(row)) ?? 0) + 1);
    return [...map.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  };
  const byCategory = countBy((row) => displayCategory(row.categoryLabel));
  const byStatus = countBy((row) => row.status);
  const total = rows.length;
  const resolved = rows.filter((row) => row.status === "resuelto" || row.status === "cerrado").length;

  const workbook = new ExcelJS.Workbook();
  workbook.creator = "TI SmartDesk";
  workbook.created = new Date();

  // Hoja 1: Incidencias, exactamente seis columnas.
  const detail = workbook.addWorksheet("Incidencias", { views: [{ state: "frozen", ySplit: 1 }] });
  detail.columns = [
    { header: COLUMNS[0], key: "date", width: 13 },
    { header: COLUMNS[1], key: "time", width: 9 },
    { header: COLUMNS[2], key: "teacher", width: 30 },
    { header: COLUMNS[3], key: "message", width: 64 },
    { header: COLUMNS[4], key: "category", width: 28 },
    { header: COLUMNS[5], key: "context", width: 52 },
  ];
  headerStyle(detail, 1, COLUMNS.length);
  rows.forEach((row) => {
    const added = detail.addRow({
      date: peruDate.format(row.incidentDate),
      time: row.incidentTime,
      teacher: row.teacherName ?? row.requesterName,
      message: row.originalMessage,
      category: displayCategory(row.categoryLabel),
      context: row.contextualization ?? "",
    });
    added.eachCell({ includeEmpty: true }, (cell) => {
      cell.alignment = { vertical: "top", wrapText: true };
    });
    added.getCell(5).font = { bold: true, color: { argb: statusColor(row.status) } };
  });
  detail.autoFilter = { from: "A1", to: "F1" };
  if (total === 0) {
    detail.addRow(["Sin registros en el periodo seleccionado.", "", "", "", "", ""]);
  }

  // Hoja 2: Resumen con periodo, filtros y estadísticas.
  const summary = workbook.addWorksheet("Resumen", { views: [{ showGridLines: false }] });
  summary.mergeCells("A1:D1");
  summary.getCell("A1").value = "TI SMARTDESK · REPORTE INSTITUCIONAL DE INCIDENCIAS";
  summary.getCell("A1").font = { size: 16, bold: true, color: { argb: WHITE } };
  summary.getCell("A1").fill = { type: "pattern", pattern: "solid", fgColor: { argb: NAVY } };
  summary.getCell("A1").alignment = { vertical: "middle" };
  summary.getRow(1).height = 34;

  summary.getCell("A2").value = `Periodo: ${peruDay(q.from)} al ${peruDay(q.to)}`;
  summary.getCell("A2").font = { bold: true };
  summary.getCell("C2").value = `Generado: ${peruDateTime.format(new Date())}`;
  summary.getCell("C2").alignment = { horizontal: "right" };
  summary.getCell("A3").value = "Fuente: datos reales de Neon PostgreSQL. La exportación no modifica registros.";
  summary.getCell("A3").font = { italic: true, size: 10, color: { argb: MUTED } };

  const filterText = [
    filterLabels.category ? `Categoría: ${displayCategory(filterLabels.category)}` : null,
    q.status ? `Estado: ${q.status}` : null,
    q.requestType ? `Tipo: ${q.requestType}` : null,
    filterLabels.teacher ? `Docente: ${filterLabels.teacher}` : null,
  ].filter(Boolean).join(" · ") || "Sin filtros adicionales";
  summary.getCell("A4").value = `Filtros: ${filterText}`;
  summary.getCell("A4").font = { italic: true, size: 10, color: { argb: MUTED } };

  const indicators: Array<[string, number | string]> = [
    ["Total de incidencias", total],
    ["Resueltos y cerrados", resolved],
    ["Porcentaje de resolución", total ? resolved / total : 0],
    ["Pendientes", rows.filter((row) => row.status === "pendiente").length],
    ["En atención", rows.filter((row) => row.status === "en_atencion").length],
    ["Descartados", rows.filter((row) => row.status === "descartado").length],
  ];
  summary.getCell("A6").value = "INDICADOR";
  summary.getCell("B6").value = "VALOR";
  headerStyle(summary, 6, 2);
  indicators.forEach(([label, value], index) => {
    const target = summary.getCell(`B${7 + index}`);
    target.value = value;
    if (label === "Porcentaje de resolución") target.numFmt = "0.0%";
  });
  indicators.forEach(([label], index) => {
    summary.getCell(`A${7 + index}`).value = label;
  });

  summary.getCell("D6").value = "CATEGORÍA";
  summary.getCell("E6").value = "CANTIDAD";
  summary.getCell("F6").value = "PARTICIPACIÓN";
  headerStyle(summary, 6, 6);
  summary.getRow(6).eachCell({ includeEmpty: true }, (cell, column) => {
    if (column < 4) return;
    cell.font = { bold: true, color: { argb: WHITE } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: BLUE } };
  });
  byCategory.forEach(([label, value], index) => {
    const rowNumber = 7 + index;
    summary.getCell(`D${rowNumber}`).value = label;
    summary.getCell(`E${rowNumber}`).value = value;
    const share = summary.getCell(`F${rowNumber}`);
    share.value = total ? value / total : 0;
    share.numFmt = "0.0%";
  });

  const statusHeader = Math.max(7 + byCategory.length, 8) + 1;
  summary.getCell(`A${statusHeader}`).value = "ESTADO";
  summary.getCell(`B${statusHeader}`).value = "CANTIDAD";
  headerStyle(summary, statusHeader, 2);
  byStatus.forEach(([label, value], index) => {
    summary.getCell(`A${statusHeader + 1 + index}`).value = label;
    summary.getCell(`B${statusHeader + 1 + index}`).value = value;
  });

  [26, 16, 22, 34, 12, 14].forEach((width, index) => { summary.getColumn(index + 1).width = width; });

  const buffer = Buffer.from(await workbook.xlsx.writeBuffer());
  await audit(req, "report_downloaded", "reports", undefined, { from: q.from, to: q.to, rows: total });
  res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  res.setHeader("Content-Disposition", `attachment; filename="TI_SmartDesk_${sanitizeFilename(q.from)}_${sanitizeFilename(q.to)}.xlsx"`);
  res.send(buffer);
}));

r.get("/meta", requirePermission("reports:read"), (_req, res) => ok(res, {
  sheets: ["Incidencias", "Resumen"],
  columns: COLUMNS,
  note: "La hoja Incidencias conserva las seis columnas institucionales; Resumen agrega estadísticas y filtros.",
}));

export default r;
