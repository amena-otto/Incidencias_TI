import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { parseChat } from "../importer/whatsapp.js";
import { correlate } from "./context.js";

// El conjunto de personal ya viene normalizado desde staff_directory.
const staffNames = new Set(["personal ti"]);
const options = { staffNames, windowMinutes: 90 };

describe("Correlación de contexto", () => {
  it("asocia seguimiento y solución explícita del personal TI", () => {
    const messages = parseChat([
      "26/11/26 10:00 - Docente Uno: No funciona el proyector en el aula 3",
      "26/11/26 10:02 - Personal TI: Voy a verificar el proyector del aula 3",
      "26/11/26 10:05 - Personal TI: Ya se solucionó el proyector del aula 3",
    ].join("\n"));

    const result = correlate(messages, 0, "TI · Equipos audiovisuales", options);

    assert.deepEqual(result.responses.map((response) => response.role), ["seguimiento", "confirmacion"]);
    assert.ok(result.solutionEvidence);
    assert.equal(result.suggestedStatus, "resuelto");
    assert.match(result.contextualization, /Evidencia de solución/);
    assert.match(result.explanation, /validación humana/);
    assert.equal(result.uncertain, false);
  });

  it("redacta la regularización de marcación de salida", () => {
    const messages = parseChat([
      "26/11/26 10:00 - Docente Prueba: No pude firmar mi salida",
      "26/11/26 10:02 - Personal TI: Ya se regularizó su marcación",
    ].join("\n"));

    const result = correlate(messages, 0, "Asistencia · Marcación y asistencia", options);

    assert.equal(result.suggestedStatus, "resuelto");
    assert.match(result.contextualization, /Regularización de marcación de salida hecha/);
  });

  it("marca como incierta una solución cuando hay reportes concurrentes", () => {
    const messages = parseChat([
      "26/11/26 10:00 - Docente Uno: No funciona el proyector",
      "26/11/26 10:01 - Docente Dos: No funciona el proyector",
      "26/11/26 10:02 - Sistema: Docente Dos cambió el asunto del grupo a \"Aula 3\"",
      "26/11/26 10:03 - Personal TI: Ya se solucionó",
    ].join("\n"));

    const result = correlate(messages, 0, "TI · Equipos audiovisuales", options);

    assert.equal(result.responses.length, 1);
    assert.equal(result.responses[0].uncertain, true);
    assert.equal(result.uncertain, true);
    assert.equal(result.suggestedStatus, "resuelto");
  });

  it("ignora comunicados y agradecimientos; no inventa solución", () => {
    const messages = parseChat([
      "26/11/26 10:00 - Docente Uno: No tengo conexión a Internet",
      "26/11/26 10:02 - Personal TI: Se les recuerda enviar sus notas",
      "26/11/26 10:03 - Docente Uno: Gracias por reportar",
    ].join("\n"));

    const result = correlate(messages, 0, "TI · Redes e Internet", options);

    assert.equal(result.responses.length, 0);
    assert.equal(result.solutionEvidence, null);
    assert.equal(result.suggestedStatus, "pendiente");
    assert.equal(result.contextualization, "");
  });

  it("no cruza mensajes fuera de la ventana configurada", () => {
    const messages = parseChat([
      "26/11/26 10:00 - Docente Uno: No funciona la impresora",
      "26/11/26 10:10 - Personal TI: Ya se solucionó la impresora",
    ].join("\n"));

    const result = correlate(messages, 0, "TI · Impresoras", { staffNames, windowMinutes: 5 });

    assert.equal(result.responses.length, 0);
    assert.equal(result.suggestedStatus, "pendiente");
  });
});
