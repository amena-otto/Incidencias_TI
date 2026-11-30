import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  boundedText,
  dateStringSchema,
  limaDateOnly,
  limaDateTime,
  paginationSchema,
  reportRangeSchema,
  sanitizeFilename,
  sha256,
  timeStringSchema,
  uuidSchema,
} from "./validation.js";

describe("Validación central", () => {
  it("acepta fechas reales y rechaza fechas imposibles", () => {
    assert.equal(dateStringSchema.safeParse("2024-02-29").success, true);
    assert.equal(dateStringSchema.safeParse("2023-02-29").success, false);
    assert.equal(dateStringSchema.safeParse("2026-13-01").success, false);
    assert.equal(dateStringSchema.safeParse("26/11/2026").success, false);
  });

  it("exige horas HH:mm de 24 horas", () => {
    assert.equal(timeStringSchema.safeParse("00:00").success, true);
    assert.equal(timeStringSchema.safeParse("23:59").success, true);
    assert.equal(timeStringSchema.safeParse("24:00").success, false);
    assert.equal(timeStringSchema.safeParse("12:60").success, false);
  });

  it("convierte correctamente la hora de Lima a UTC", () => {
    assert.equal(limaDateTime("2026-11-26", "10:00").toISOString(), "2026-11-26T15:00:00.000Z");
    assert.equal(limaDateOnly("2026-11-26").toISOString(), "2026-11-26T17:00:00.000Z");
    assert.throws(() => limaDateTime("31/02/2026"), /Fecha inválida/);
    assert.throws(() => limaDateTime("2026-11-26", "24:00"), /Hora inválida/);
  });

  it("limpia caracteres de control y aplica límites de longitud", () => {
    assert.equal(boundedText(10).parse("  hola\u0000mundo  "), "holamundo");
    assert.equal(boundedText(5).safeParse("abcdef").success, false);
    assert.equal(boundedText(5).safeParse("   ").success, false);
  });

  it("valida UUID y rangos de fechas", () => {
    assert.equal(uuidSchema.safeParse("3b241101-e2bb-4255-8caf-4136c566a962").success, true);
    assert.equal(uuidSchema.safeParse("no-uuid").success, false);
    assert.equal(reportRangeSchema.safeParse({ from: "2026-11-01", to: "2026-11-26" }).success, true);
    assert.equal(reportRangeSchema.safeParse({ from: "2026-11-26", to: "2026-11-01" }).success, false);
  });

  it("normaliza paginación sin permitir límites excesivos", () => {
    const parsed = paginationSchema().parse({ page: "2", limit: "30" });
    assert.deepEqual(parsed, { page: 2, limit: 30, sortBy: "date", sortDir: "desc" });
    assert.equal(paginationSchema(25, 50).safeParse({ limit: "51" }).success, false);
    assert.equal(paginationSchema().safeParse({ page: "0" }).success, false);
  });

  it("genera huellas deterministas y nombres de archivo seguros", () => {
    assert.equal(sha256("a", "bc"), sha256("a", "bc"));
    assert.notEqual(sha256("a", "bc"), sha256("ab", "c"));
    assert.equal(sanitizeFilename("Árbol de Navidad"), "Arbol_de_Navidad");
    assert.equal(sanitizeFilename("///"), "reporte");
  });
});
