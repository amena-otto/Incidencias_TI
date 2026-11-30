import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { parseChat } from "../importer/whatsapp.js";
import { classify, classifyMessage } from "./rules.js";
import { CATEGORY_NAMES } from "./categories.js";

const REPORT_DATE = "26/11/26 10:00";

function classifyText(text: string) {
  return classifyMessage(parseChat(`${REPORT_DATE} - Docente Prueba: ${text}`)[0]);
}

describe("Clasificador V3", () => {
  it("clasifica las 13 categorías canónicas con reglas positivas", () => {
    const examples: Array<[string, string]> = [
      ["No tengo conexión a Internet", "TI · Redes e Internet"],
      ["No funciona el proyector", "TI · Equipos audiovisuales"],
      ["La laptop del aula no enciende", "TI · Hardware y periféricos"],
      ["No puedo ingresar a Jaguar", "TI · Software y plataformas"],
      ["La impresora no imprime", "TI · Impresoras"],
      ["No pude firmar mi salida", "Asistencia · Marcación y asistencia"],
      ["No hay corriente en el tomacorriente", "Infraestructura · Electricidad y mantenimiento"],
      ["El laboratorio está cerrado", "Operaciones · Apertura y acceso a ambientes"],
      ["Faltan sillas en el aula", "Operaciones · Mobiliario y materiales"],
      ["Solicitud de programación de laboratorio", "Operaciones · Programación de laboratorios"],
      ["Falta personal de limpieza", "Operaciones · Limpieza y ambiente"],
      ["Hay derrame de mercurio", "Seguridad · Salud y ambiente"],
      ["Necesito apoyo técnico", "Otros · Solicitud de apoyo sin detalle"],
    ];
    assert.equal(CATEGORY_NAMES.length, 13);
    for (const [text, expected] of examples) {
      const result = classifyText(text);
      assert.ok(result, `Se esperaba candidato para: ${text}`);
      assert.equal(result.categoryLabel, expected, text);
    }
  });

  it("excluye respuestas, confirmaciones, comunicados y multimedia", () => {
    const excluded = [
      "Gracias por reportar",
      "Ya se solucionó",
      "Se les recuerda enviar sus notas",
      "Mensaje eliminado",
    ];
    for (const text of excluded) {
      assert.equal(classifyText(text), null, text);
    }
    const multimedia = parseChat("26/11/26 10:00 - Docente: Multimedia omitido")[0];
    assert.equal(classifyMessage(multimedia), null);
  });

  it("no clasifica 'no puedo ingresar' genérico como software", () => {
    assert.equal(classifyText("No puedo ingresar"), null);
    const laboratory = classifyText("No puedo ingresar al laboratorio");
    assert.equal(laboratory?.categoryLabel, "Operaciones · Apertura y acceso a ambientes");
  });

  it("marca coincidencias múltiples como ambiguas y no seleccionadas", () => {
    const result = classifyText("No funciona el proyector y faltan sillas en el aula");
    assert.ok(result);
    assert.equal(result.ambiguous, true);
    assert.equal(result.selected, false);
    assert.equal(result.confidence, "baja");
    assert.ok(result.matchedCategories.length >= 2);
  });

  it("no selecciona automáticamente solicitudes de apoyo sin detalle", () => {
    const result = classifyText("Necesito apoyo técnico");
    assert.equal(result?.confidence, "baja");
    assert.equal(result?.selected, false);
  });

  it("tolera errores ortográficos y expresiones coloquiales", () => {
    assert.equal(classifyText("No tengo intermet")?.categoryLabel, "TI · Redes e Internet");
    assert.equal(classifyText("Mi kaptop no enciende")?.categoryLabel, "TI · Hardware y periféricos");
    assert.equal(classifyText("Xfa abrir el lab")?.categoryLabel, "Operaciones · Apertura y acceso a ambientes");
  });

  it("explica la clasificación y conserva el mensaje original", () => {
    const messages = parseChat("26/11/26 10:00 - Docente Uno: No tengo conexión a Internet");
    const [candidate] = classify(messages);
    assert.equal(candidate.originalMessage, "No tengo conexión a Internet");
    assert.match(candidate.explanation, /Regla con peso/);
    assert.equal(candidate.selected, true);
  });
});
