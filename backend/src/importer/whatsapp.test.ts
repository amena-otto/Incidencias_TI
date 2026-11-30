import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { parseChat, parseConversation } from "./whatsapp.js";

describe("Importador de WhatsApp", () => {
  it("reconoce exportación Android con año de dos dígitos y conserva multilínea", () => {
    const result = parseConversation([
      "[6/11/26, 13:48:10] Docente Uno: No pude firmar mi salida",
      "Necesito regularización",
      "[6/11/26, 13:49:00] Personal TI: Buenas tardes, se verifica",
    ].join("\n"));
    assert.equal(result.messages.length, 2);
    assert.equal(result.messages[0].dateString, "2026-11-06");
    assert.equal(result.messages[0].time, "13:48");
    assert.match(result.messages[0].text, /No pude firmar mi salida\nNecesito regularización/);
    assert.equal(result.messages[1].sender, "Personal TI");
    assert.equal(result.detectedFormat, "android");
  });

  it("reconoce iOS con año de cuatro dígitos, AM/PM y Unicode", () => {
    const source = [
      "[11/12/2026, 8:05:05 a. m.] Ana Pérez: No tengo conexión al Wi-Fi 😓",
      "[11/12/2026, 4:15:00 p. m.] Ana Pérez: Ya funciona ¡gracias!",
    ].join("\n");
    const result = parseConversation(source, { monthFirst: true });
    assert.equal(result.messages.length, 2);
    assert.equal(result.messages[0].time, "08:05");
    assert.equal(result.messages[1].time, "16:15");
    assert.match(result.messages[0].text, /Wi-Fi 😓/);
    assert.equal(result.messages[0].dateString, "2026-11-12");
  });

  it("reconoce formato de escritorio y BOM UTF-8", () => {
    const source = "\uFEFF2/11/26 20:01 - Docente A: No funciona el proyector\n3/11/26 08:30 - Docente B: Faltan sillas";
    const result = parseConversation(source);
    assert.equal(result.messages.length, 2);
    assert.equal(result.detectedFormat, "desktop");
    assert.equal(result.messages[0].sender, "Docente A");
  });

  it("marca sistema, eliminados y multimedia sin interpretable", () => {
    const result = parseConversation([
      "26/11/26 20:10 - Sistema: Ana se unió al grupo",
      "26/11/26 20:11 - Ana: Mensaje eliminado",
      "26/11/26 20:12 - Ana: <Multimedia omitido>",
      "26/11/26 20:13 - Ana: No puedo ingresar a Jaguar",
    ].join("\n"));
    assert.deepEqual(result.messages.map((message) => message.kind), ["system", "deleted", "multimedia", "chat"]);
    assert.deepEqual(result.messages.map((message) => message.interpretable), [false, false, false, true]);
  });

  it("no agrega mensajes de sistema al mensaje anterior", () => {
    const messages = parseChat([
      "26/11/26 20:00 - Ana: Reporto falla",
      "26/11/26 20:01 - Sistema: Ana cambió el asunto del grupo a \"Aula 3\"",
    ].join("\n"));
    assert.equal(messages.length, 2);
    assert.equal(messages[0].text, "Reporto falla");
  });

  it("rechaza fechas inválidas sin convertirlas silenciosamente", () => {
    const result = parseConversation([
      "31/02/26 10:00 - Ana: Fecha imposible",
      "26/11/26 10:00 - Ana: Fecha válida",
    ].join("\n"));
    assert.equal(result.invalidDates, 1);
    assert.equal(result.messages.length, 1);
    assert.equal(result.messages[0].text, "Fecha válida");
  });

  it("genera identificadores estables y posiciones", () => {
    const source = "26/11/26 10:00 - Ana: No funciona el proyector";
    assert.equal(parseChat(source)[0].id, parseChat(source)[0].id);
    assert.equal(parseChat(source)[0].position, 1);
    assert.notEqual(parseChat(source)[0].id, parseChat("26/11/26 10:00 - Ana: Otra cosa")[0].id);
  });
});
