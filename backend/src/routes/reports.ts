import { Router } from "express";
import ExcelJS, { type Worksheet } from "exceljs";
import { and, asc, eq, gte, lte } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db/client.js";
import { imports as chatImports, incidents, profiles, teachers } from "../db/schema.js";
import { asyncHandler, errors, ok } from "../lib/http.js";
import { audit, requirePermission } from "../auth/middleware.js";
import { dateStringSchema, limaDateTime, reportRangeSchema, sanitizeFilename, uuidSchema } from "../lib/validation.js";

const r = Router();

const NAVY = "FF172D46";
const BLUE = "FF176B98";
const LIGHT = "FFE8F1F7";
const GREEN = "FF2E7D5B";
const ORANGE = "FFD98324";
const RED = "FFB42318";
const WHITE = "FFFFFFFF";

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

function statusColor(status: string): string {
  if (status === "resuelto" || status === "cerrado") return GREEN;
  if (status === "pendiente") return ORANGE;
  if (status === "descartado") return RED;
  return BLUE;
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

  const [rows, importRows] = await Promise.all([
    db.select({
      id: incidents.id, incidentDate: incidents.incidentDate, incidentTime: incidents.incidentTime,
      requesterName: incidents.requesterName, originalMessage: incidents.originalMessage,
      categoryLabel: incidents.categoryLabel, contextualization: incidents.contextualization,
      status: incidents.status, solution: incidents.solution,
      responsible: profiles.fullName, teacherName: teachers.fullName,
    }).from(incidents)
      .leftJoin(profiles, eq(incidents.assignedTo, profiles.id))
      .leftJoin(teachers, eq(incidents.teacherId, teachers.id))
      .where(where).orderBy(asc(incidents.incidentDate)),
    db.select().from(chatImports)
      .where(and(gte(chatImports.importedAt, limaDateTime(q.from, "00:00")), lte(chatImports.importedAt, limaDateTime(q.to, "23:59"))))
      .orderBy(asc(chatImports.importedAt)),
  ]);

  const countBy = (key: (row: (typeof rows)[number]) => string) => {
    const map = new Map<string, number>();
    for (const row of rows) map.set(key(row), (map.get(key(row)) ?? 0) + 1);
    return [...map.entries()].sort((a, b) => b[1] - a[1]);
  };
  const byCategory = countBy((row) => row.categoryLabel);
  const byStatus = countBy((row) => row.status);
  const total = rows.length;
  const resolved = rows.filter((row) => row.status === "resuelto" || row.status === "cerrado").length;

  const workbook = new ExcelJS.Workbook();
  workbook.creator = "TI SmartDesk";
  workbook.created = new Date();

  // Hoja 1: Dashboard (tablas visuales; ExcelJS no genera gráficos nativos).
  const dash = workbook.addWorksheet("Dashboard", { views: [{ showGridLines: false }] });
  dash.mergeCells("A1:H1");
  dash.getCell("A1").value = "TI SMARTDESK · REPORTE INSTITUCIONAL DE INCIDENCIAS";
  dash.getCell("A1").font = { size: 16, bold: true, color: { argb: WHITE } };
  dash.getCell("A1").fill = { type: "pattern", pattern: "solid", fgColor: { argb: NAVY } };
  dash.getCell("A1").alignment = { vertical: "middle" };
  dash.getRow(1).height = 34;
  dash.getCell("A2").value = `Periodo: ${q.from} al ${q.to}`;
  dash.getCell("D2").value = `Generado: ${new Date().toLocaleString("es-PE", { timeZone: "America/Lima" })}`;
  dash.getCell("A3").value = "Fuente: datos reales de Neon PostgreSQL. Fórmula resolución = (resueltos + cerrados) / total.";
  dash.getCell("A3").font = { italic: true, size: 10, color: { argb: "FF667788" } };

  const indicators: Array<[string, number]> = [
    ["Total de incidencias", total],
    ["Pendientes", rows.filter((row) => row.status === "pendiente").length],
    ["En atención", rows.filter((row) => row.status === "en_atencion").length],
    ["Resueltos", rows.filter((row) => row.status === "resuelto").length],
    ["Cerrados", rows.filter((row) => row.status === "cerrado").length],
    ["Descartados", rows.filter((row) => row.status === "descartado").length],
  ];
  dash.getCell("A5").value = "INDICADOR";
  dash.getCell("B5").value = "VALOR";
  headerStyle(dash, 5, 2);
  indicators.forEach(([label, value], index) => {
    dash.getCell(`A${6 + index}`).value = label;
    dash.getCell(`B${6 + index}`).value = value;
  });
  dash.getCell("A13").value = "Porcentaje de resolución";
  dash.getCell("B13").value = total ? resolved / total : 0;
  dash.getCell("B13").numFmt = "0.0%";
  dash.getCell("A14").value = "Importaciones en el periodo";
  dash.getCell("B14").value = importRows.length;

  dash.getCell("D5").value = "CATEGORÍA";
  dash.getCell("E5").value = "CANTIDAD";
  dash.getCell("F5").value = "BARRA VISUAL";
  headerStyle(dash, 5, 6);
  dash.getRow(5).eachCell({ includeEmpty: true }, (cell, column) => {
    if (column < 4) return;
    cell.font = { bold: true, color: { argb: WHITE } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: BLUE } };
  });
  const maxCategory = Math.max(1, ...byCategory.map(([, value]) => value));
  byCategory.forEach(([label, value], index) => {
    const row = 6 + index;
    dash.getCell(`D${row}`).value = label;
    dash.getCell(`E${row}`).value = value;
    const cell = dash.getCell(`F${row}`);
    cell.value = "█".repeat(Math.max(1, Math.round((value / maxCategory) * 18)));
    cell.font = { color: { argb: BLUE } };
  });
  [12, 14, 26, 34, 12, 24, 12, 12].forEach((width, index) => { dash.getColumn(index + 1).width = width; });

  // Hoja 2: Incidencias.
  const detail = workbook.addWorksheet("Incidencias");
  detail.columns = [
    { header: "ID", key: "id", width: 38 },
    { header: "Fecha", key: "date", width: 13 },
    { header: "Hora", key: "time", width: 9 },
    { header: "Docente", key: "teacher", width: 26 },
    { header: "Mensaje original", key: "message", width: 60 },
    { header: "Categoría", key: "category", width: 32 },
    { header: "Contextualización", key: "context", width: 50 },
    { header: "Estado", key: "status", width: 14 },
    { header: "Responsable", key: "responsible", width: 24 },
    { header: "Solución", key: "solution", width: 50 },
  ];
  headerStyle(detail, 1, detail.columns.length);
  rows.forEach((row) => {
    const added = detail.addRow({
      id: row.id,
      date: row.incidentDate.toLocaleDateString("es-PE", { timeZone: "America/Lima" }),
      time: row.incidentTime,
      teacher: row.teacherName ?? row.requesterName,
      message: row.originalMessage,
      category: row.categoryLabel,
      context: row.contextualization ?? "",
      status: row.status,
      responsible: row.responsible ?? "",
      solution: row.solution ?? "",
    });
    added.getCell(8).font = { bold: true, color: { argb: statusColor(row.status) } };
    added.eachCell((cell) => { cell.alignment = { vertical: "top", wrapText: true }; });
  });
  detail.autoFilter = { from: "A1", to: "J1" };
  detail.views = [{ state: "frozen", ySplit: 1 }];

  // Hoja 3: Resumen con porcentajes y totales.
  const summary = workbook.addWorksheet("Resumen", { views: [{ showGridLines: false }] });
  summary.addRow(["Categoría", "Cantidad", "Participación"]);
  headerStyle(summary, 1, 3);
  byCategory.forEach(([label, value]) => summary.addRow([label, value, total ? value / total : 0]));
  const categoryTotalRow = summary.rowCount + 1;
  summary.addRow(["TOTAL", { formula: `SUM(B2:B${categoryTotalRow - 1})` }, { formula: `SUM(C2:C${categoryTotalRow - 1})` }]);
  summary.addRow([]);
  const statusHeader = summary.rowCount + 1;
  summary.addRow(["Estado", "Cantidad", "Participación"]);
  headerStyle(summary, statusHeader, 3);
  byStatus.forEach(([label, value]) => summary.addRow([label, value, total ? value / total : 0]));
  summary.getColumn(1).width = 40;
  summary.getColumn(2).width = 16;
  summary.getColumn(3).width = 18;
  summary.eachRow((row) => { row.getCell(3).numFmt = "0.0%"; });
  summary.getRow(categoryTotalRow).font = { bold: true };
  summary.getRow(categoryTotalRow).fill = { type: "pattern", pattern: "solid", fgColor: { argb: LIGHT } };

  // Hoja 4: Importaciones.
  const importsSheet = workbook.addWorksheet("Importaciones");
  importsSheet.columns = [
    { header: "Archivo de origen", key: "source", width: 40 },
    { header: "Fecha de importación", key: "date", width: 24 },
    { header: "Total de mensajes", key: "total", width: 20 },
    { header: "Registros guardados", key: "saved", width: 22 },
    { header: "Duplicados omitidos", key: "duplicates", width: 22 },
  ];
  headerStyle(importsSheet, 1, importsSheet.columns.length);
  importRows.forEach((row) => importsSheet.addRow({
    source: row.sourceName ?? "Sin nombre",
    date: row.importedAt.toLocaleString("es-PE", { timeZone: "America/Lima" }),
    total: row.totalMessages,
    saved: row.candidateCount,
    duplicates: row.duplicatesOmitted,
  }));
  importsSheet.autoFilter = { from: "A1", to: "E1" };
  importsSheet.views = [{ state: "frozen", ySplit: 1 }];

  if (total === 0 && importRows.length === 0) {
    dash.getCell("A16").value = "No hay registros en el periodo seleccionado. Los indicadores muestran cero real, no datos estimados.";
    dash.getCell("A16").font = { italic: true, color: { argb: ORANGE } };
  }

  const buffer = Buffer.from(await workbook.xlsx.writeBuffer());
  await audit(req, "report_downloaded", "reports", undefined, { from: q.from, to: q.to, rows: total });
  res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  res.setHeader("Content-Disposition", `attachment; filename="TI_SmartDesk_${sanitizeFilename(q.from)}_${sanitizeFilename(q.to)}.xlsx"`);
  res.send(buffer);
}));

r.get("/meta", requirePermission("reports:read"), (_req, res) => ok(res, {
  sheets: ["Dashboard", "Incidencias", "Resumen", "Importaciones"],
  chartsNative: false,
  note: "ExcelJS genera tablas visuales y barras de caracteres; no gráficos nativos de Excel.",
}));

export default r;
