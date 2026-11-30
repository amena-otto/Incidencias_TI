import ExcelJS from "exceljs";
import { normalize } from "../lib/text.js";

export type TeacherImportRow = {
  rowNumber: number;
  nombres: string;
  apellidos: string;
  fullName: string;
  email: string;
  code: string;
  alias: string;
  errors: string[];
  duplicate: boolean;
  selected: boolean;
};

const HEADERS = ["Nombres", "Apellidos", "Nombre completo", "Correo institucional", "Código de docente", "Alias"];

function headerKey(value: string): string {
  return normalize(value).replace(/\s/g, "");
}

export async function buildTeacherTemplate(): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("Docentes");
  sheet.addRow(HEADERS);
  sheet.getRow(1).eachCell((cell) => {
    cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF172D46" } };
  });
  HEADERS.forEach((_, index) => { sheet.getColumn(index + 1).width = 26; });
  sheet.autoFilter = { from: "A1", to: "F1" };
  sheet.views = [{ state: "frozen", ySplit: 1 }];

  const help = workbook.addWorksheet("Instrucciones");
  help.addRow(["TI SmartDesk — Plantilla de docentes"]);
  help.addRow([]);
  help.addRow(["Completa una fila por docente. No se inventarán datos ausentes."]);
  help.addRow(["Se requiere 'Nombre completo' o la combinación de 'Nombres' y 'Apellidos'."]);
  help.addRow(["El alias es opcional y se usa para reconocer al docente en WhatsApp."]);
  help.addRow([]);
  help.addRow(["Las coincidencias aproximadas se muestran como sugerencia, nunca se guardan automáticamente."]);
  help.getColumn(1).width = 100;
  help.getRow(1).font = { bold: true, size: 14 };

  return Buffer.from(await workbook.xlsx.writeBuffer());
}

export async function parseTeacherWorkbook(buffer: Buffer): Promise<{ rows: TeacherImportRow[]; totalRows: number }> {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer as unknown as ExcelJS.Buffer);
  const sheet = workbook.worksheets[0];
  if (!sheet) throw new Error("El archivo Excel no contiene hojas");

  const headers: Record<string, number> = {};
  sheet.getRow(1).eachCell((cell, column) => {
    const key = headerKey(String(cell.value ?? ""));
    if (key) headers[key] = column;
  });
  const column = (...names: string[]): number | undefined => names.map((name) => headers[headerKey(name)]).find((value) => value !== undefined);
  const colNames = column("Nombres", "Names", "Nombre");
  const colLast = column("Apellidos", "Lastnames", "Apellido");
  const colFull = column("Nombrecompleto", "Fullname", "Nombre");
  const colEmail = column("Correoinstitucional", "Email", "Correo");
  const colCode = column("Codigodedocente", "Codigo", "Code");
  const colAlias = column("Alias");

  if (!colFull && !(colNames && colLast)) {
    throw new Error("No se encontraron las columnas 'Nombre completo' o 'Nombres' y 'Apellidos'");
  }

  const valueAt = (row: ExcelJS.Row, index?: number): string => (index ? String(row.getCell(index).value ?? "").trim() : "");
  const rows: TeacherImportRow[] = [];
  const seen = new Set<string>();

  for (let rowNumber = 2; rowNumber <= sheet.rowCount; rowNumber += 1) {
    const row = sheet.getRow(rowNumber);
    const nombres = valueAt(row, colNames);
    const apellidos = valueAt(row, colLast);
    const fullName = valueAt(row, colFull) || [nombres, apellidos].filter(Boolean).join(" ");
    const email = valueAt(row, colEmail);
    const code = valueAt(row, colCode);
    const alias = valueAt(row, colAlias);
    const errors: string[] = [];

    if (![nombres, apellidos, fullName, email, code, alias].some(Boolean)) continue;
    if (fullName.length < 4) errors.push("Falta el nombre completo");
    if (fullName.length > 180) errors.push("El nombre supera 180 caracteres");
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.push("Correo institucional inválido");

    const key = normalize(fullName);
    const duplicate = Boolean(key && seen.has(key));
    if (key) seen.add(key);
    if (duplicate) errors.push("Nombre duplicado dentro del archivo");

    rows.push({
      rowNumber,
      nombres,
      apellidos,
      fullName,
      email,
      code,
      alias,
      errors,
      duplicate,
      selected: errors.length === 0,
    });
  }

  return { rows, totalRows: rows.length };
}

export async function buildTeacherExport(teachers: Array<{ fullName: string; email: string | null; active: boolean; aliases: string[] }>): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("Docentes");
  sheet.addRow(["Nombre completo", "Correo institucional", "Activo", "Alias"]);
  for (const teacher of teachers) {
    sheet.addRow([teacher.fullName, teacher.email ?? "", teacher.active ? "Sí" : "No", teacher.aliases.join("; ")]);
  }
  sheet.getRow(1).eachCell((cell) => {
    cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF172D46" } };
  });
  [36, 36, 12, 40].forEach((width, index) => { sheet.getColumn(index + 1).width = width; });
  sheet.autoFilter = { from: "A1", to: "D1" };
  sheet.views = [{ state: "frozen", ySplit: 1 }];
  return Buffer.from(await workbook.xlsx.writeBuffer());
}
