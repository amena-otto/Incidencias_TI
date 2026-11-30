import ExcelJS from "exceljs";
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { buildTeacherExport, buildTeacherTemplate, parseTeacherWorkbook } from "./excel.js";

async function toBuffer(workbook: ExcelJS.Workbook): Promise<Buffer> {
  return Buffer.from(await workbook.xlsx.writeBuffer());
}

describe("Excel de docentes", () => {
  it("genera una plantilla con encabezados e instrucciones", async () => {
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(Buffer.from(await buildTeacherTemplate()) as unknown as ExcelJS.Buffer);

    assert.deepEqual(workbook.worksheets.map((sheet) => sheet.name), ["Docentes", "Instrucciones"]);
    const headers = [1, 2, 3, 4, 5, 6].map((column) => String(workbook.worksheets[0].getCell(1, column).value));
    assert.deepEqual(headers, ["Nombres", "Apellidos", "Nombre completo", "Correo institucional", "Código de docente", "Alias"]);
    assert.match(String(workbook.worksheets[1].getCell(1, 1).value), /Plantilla de docentes/);
  });

  it("valida nombres, correos y duplicados durante la previsualización", async () => {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet("Docentes");
    sheet.addRow(["Nombres", "Apellidos", "Nombre completo", "Correo institucional", "Código de docente", "Alias"]);
    sheet.addRow(["Ana", "Pérez", "", "ana@institucion.edu.pe", "T-001", "La profe Ana"]);
    sheet.addRow(["", "", "Beto López", "beto@institucion.edu.pe", "T-002", ""]);
    sheet.addRow(["", "", "Ana Perez", "ana2@institucion.edu.pe", "T-003", ""]);
    sheet.addRow(["", "", "", "correo-invalido", "T-004", ""]);

    const { rows, totalRows } = await parseTeacherWorkbook(await toBuffer(workbook));

    assert.equal(totalRows, 4);
    assert.equal(rows[0].fullName, "Ana Pérez");
    assert.equal(rows[0].alias, "La profe Ana");
    assert.equal(rows[0].selected, true);
    assert.equal(rows[1].fullName, "Beto López");
    assert.equal(rows[2].duplicate, true);
    assert.ok(rows[2].errors.some((error) => error.includes("duplicado")));
    assert.equal(rows[2].selected, false);
    assert.ok(rows[3].errors.some((error) => error.includes("Falta el nombre completo")));
    assert.ok(rows[3].errors.some((error) => error.includes("Correo institucional inválido")));
  });

  it("acepta encabezados alternativos de nombres y apellidos", async () => {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet("Docentes");
    sheet.addRow(["Names", "Lastnames", "Email", "Code", "Alias"]);
    sheet.addRow(["Carmen", "Rojas", "carmen@institucion.edu.pe", "T-010", "Carmen R"]);

    const { rows } = await parseTeacherWorkbook(await toBuffer(workbook));

    assert.equal(rows.length, 1);
    assert.equal(rows[0].fullName, "Carmen Rojas");
    assert.equal(rows[0].selected, true);
  });

  it("exporta estado y alias sin inventar correos", async () => {
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(Buffer.from(await buildTeacherExport([
      { fullName: "Ana Pérez", email: "ana@institucion.edu.pe", active: true, aliases: ["La profe Ana", "Profe"] },
      { fullName: "Beto López", email: null, active: false, aliases: [] },
    ])) as unknown as ExcelJS.Buffer);

    const sheet = workbook.worksheets[0];
    assert.equal(String(sheet.getCell(1, 1).value), "Nombre completo");
    assert.equal(String(sheet.getCell(2, 3).value), "Sí");
    assert.equal(String(sheet.getCell(2, 4).value), "La profe Ana; Profe");
    assert.equal(String(sheet.getCell(3, 2).value), "");
    assert.equal(String(sheet.getCell(3, 3).value), "No");
  });
});
