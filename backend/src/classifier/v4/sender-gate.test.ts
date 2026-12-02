import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parseChat } from "../../importer/whatsapp.js";
import { normalize } from "../../lib/text.js";
import type { AliasRecord, TeacherRecord } from "../../teachers/matching.js";
import { classifyWithCatalog, GENERIC_SUPPORT_DISPLAY } from "./pipeline.js";
import { seedDictionary } from "./dictionary.js";
import { seedTemplates } from "./template-seed.js";
import { buildSenderCatalog, identifySender } from "./senders.js";
import { CONTEXT_WINDOW_MINUTES } from "./types.js";

const dictionary = seedDictionary();
const templates = seedTemplates();

function teacher(id: string, fullName: string): TeacherRecord {
  return { id, fullName, normalizedName: normalize(fullName) };
}

/** Alias sintéticos: las pruebas no dependen del catálogo real de la institución. */
const TEST_TI_ALIASES = [
  "SOPORTE TI",
  "+51 900 000 001",
  "900 000 001",
  "SOPORTE DOS",
  "SOPORTE TRES",
] as const;

function catalog(names: string[] = ["ANA PEREZ", "MARIA LOPEZ"], aliases: AliasRecord[] = []) {
  return buildSenderCatalog({
    teachers: names.map((name, index) => teacher(`t-${index + 1}`, name)),
    aliases,
    tiAliases: TEST_TI_ALIASES,
  });
}

function classify(lines: string[], senderCatalog = catalog()) {
  return classifyWithCatalog(parseChat(lines.join("\n")), {
    dictionary,
    templates,
    senderCatalog,
    windowMinutes: CONTEXT_WINDOW_MINUTES,
  });
}

describe("Corrección V4.1 · gate de remitente y correspondencia de respuestas", () => {
  it("A. Una falla de red reportada por docente reconocido genera Redes", () => {
    const [candidate] = classify([
      "21/11/26 10:11 - ANA PEREZ: No funciona Internet en el laboratorio",
    ]);
    assert.ok(candidate);
    assert.equal(candidate.requesterName, "ANA PEREZ");
    assert.equal(candidate.categoryLabel, "TI · Redes e Internet");
    assert.equal(candidate.selected, true);
  });

  it("B. TI nunca genera incidencias; un cambio de red sí contextualiza el reporte docente", () => {
    const candidates = classify([
      "21/11/26 10:00 - ANA PEREZ: No puedo conectarme al internet en el aula 203",
      "21/11/26 10:03 - SOPORTE TI: Se cambió de red",
    ]);
    assert.equal(candidates.length, 1);
    assert.equal(candidates[0].requesterName, "ANA PEREZ");
    assert.equal(candidates[0].contextOrigin, "SOLUCION_REAL");
    assert.match(candidates[0].contextualization, /Se cambió de red/);
    assert.equal(candidates[0].responses[0]?.sender, "SOPORTE TI");
    assert.equal(identifySender("SOPORTE TI", catalog()).role, "ti");
  });

  it("C. Una promesa futura de TI no acredita resolución", () => {
    const [candidate] = classify([
      "21/11/26 10:00 - ANA PEREZ: No funciona el internet",
      "21/11/26 10:04 - SOPORTE TI: Se regularizará de igual forma",
    ]);
    assert.ok(candidate);
    assert.notEqual(candidate.contextOrigin, "SOLUCION_REAL");
    assert.equal(candidate.suggestedStatus, "pendiente");
    assert.equal(candidate.responses.length, 0);
  });

  it("D. Un comunicado de programación se descarta aunque mencione laboratorio", () => {
    assert.equal(classify([
      "21/11/26 10:00 - +51 900 000 001: Se envía programación del laboratorio para mañana",
    ]).length, 0);
  });

  it("E. Una solicitud general de docente reconocido se muestra como Solicitud de apoyo TI", () => {
    const [candidate] = classify([
      "21/11/26 10:00 - ANA PEREZ: Solicito apoyo en el laboratorio",
    ]);
    assert.ok(candidate);
    assert.equal(candidate.categoryLabel, "Otros · Solicitud de apoyo sin detalle");
    assert.equal(candidate.displayCategoryLabel, GENERIC_SUPPORT_DISPLAY);
    assert.equal(candidate.selected, true);
  });

  it("F. Biopacks y materiales se excluyen por el asunto completo", () => {
    assert.equal(classify([
      "21/11/26 10:00 - ANA PEREZ: Solicito biopacks para el laboratorio",
      "21/11/26 10:05 - ANA PEREZ: Faltan materiales para el laboratorio",
    ]).length, 0);
  });

  it("G. Un remitente no identificado no genera incidencias ni selección automática", () => {
    const senderCatalog = catalog();
    assert.equal(identifySender("Julio Otto", senderCatalog).role, "desconocido");
    assert.equal(identifySender("Brando OTTO", senderCatalog).role, "desconocido");
    assert.equal(identifySender("Giulliano Otto", senderCatalog).role, "desconocido");
    assert.equal(classify([
      "21/11/26 10:00 - Julio Otto: No funciona el internet",
    ], senderCatalog).length, 0);
  });

  it("H. Un alias exacto de docente habilita la incidencia sin reescribir el remitente", () => {
    const alias: AliasRecord = {
      teacherId: "t-1",
      alias: "La profe Ana",
      normalizedAlias: normalize("La profe Ana"),
    };
    const senderCatalog = catalog(["ANA PEREZ"], [alias]);
    assert.equal(identifySender("La profe Ana", senderCatalog).role, "docente");
    const [candidate] = classify([
      "21/11/26 10:00 - La profe Ana: No funciona el proyector del aula 104",
    ], senderCatalog);
    assert.ok(candidate);
    assert.equal(candidate.requesterName, "La profe Ana");
    assert.equal(candidate.categoryLabel, "TI · Equipos audiovisuales");
  });

  it("I. Dos reportes y una respuesta genérica sin evidencia no se vinculan", () => {
    const candidates = classify([
      "21/11/26 10:00 - ANA PEREZ: No funciona internet en el aula 201",
      "21/11/26 10:01 - MARIA LOPEZ: No funciona internet en el aula 202",
      "21/11/26 10:02 - SOPORTE TI: Se conectó a la red",
    ]);
    assert.equal(candidates.length, 2);
    assert.ok(candidates.every((candidate) => candidate.responses.length === 0));
    assert.ok(candidates.every((candidate) => candidate.contextOrigin !== "SOLUCION_REAL"));
  });

  it("J. Los fragmentos consecutivos del mismo docente forman una sola incidencia", () => {
    const [candidate] = classify([
      "21/11/26 10:00 - ANA PEREZ: Buenos días",
      "21/11/26 10:01 - ANA PEREZ: No funciona internet en el aula 203",
      "21/11/26 10:02 - ANA PEREZ: Necesito apoyo por favor",
    ]);
    assert.ok(candidate);
    assert.equal(candidate.fragments?.length, 2);
    assert.match(candidate.originalMessage, /internet/);
    assert.match(candidate.originalMessage, /apoyo/);
  });

  it("K. Una respuesta anterior al reporte no se vincula", () => {
    const [candidate] = classify([
      "21/11/26 09:58 - SOPORTE TI: Se conectó a la red del aula 203",
      "21/11/26 10:00 - ANA PEREZ: No funciona internet en el aula 203",
    ]);
    assert.ok(candidate);
    assert.equal(candidate.responses.length, 0);
    assert.notEqual(candidate.contextOrigin, "SOLUCION_REAL");
  });

  it("L. Una respuesta después de 10 minutos no se vincula", () => {
    const [candidate] = classify([
      "21/11/26 10:00 - ANA PEREZ: No funciona internet en el aula 203",
      "21/11/26 10:11 - SOPORTE TI: Se conectó a la red del aula 203",
    ]);
    assert.ok(candidate);
    assert.equal(candidate.responses.length, 0);
    assert.notEqual(candidate.contextOrigin, "SOLUCION_REAL");
  });

  it("M. Otros asuntos administrativos se descartan por el asunto completo sin afectar pedidos TI", () => {
    assert.equal(classify([
      "21/11/26 10:00 - ANA PEREZ: Buenos noches me pueden aperturar el laboratorio de ciencias básicas",
      "21/11/26 10:05 - ANA PEREZ: Laboratorio de nutrición se encontró silla en ese estado",
      "21/11/26 10:10 - ANA PEREZ: Se está generando mucho ruido por los trabajos cerca del laboratorio. Tener en cuenta",
      "21/11/26 10:15 - ANA PEREZ: Por favor a ver si le dan solución al tomacorriente",
      "21/11/26 10:20 - ANA PEREZ: Envío solicitud de laboratorios",
      "21/11/26 10:25 - ANA PEREZ: Por favor si podrían alcanzar el material que solicité",
    ]).length, 0);

    assert.equal(classify([
      "21/11/26 10:00 - ANA PEREZ: No funciona Internet en el laboratorio",
      "21/11/26 10:01 - MARIA LOPEZ: Solicito apoyo en el laboratorio",
      "21/11/26 10:02 - ANA PEREZ: Apoyo en aula 105 C problemas con el proyector",
    ]).length, 3);
  });

  it("N. Una respuesta TI enviada con variante telefónica también contextualiza", () => {
    const [candidate] = classify([
      "21/11/26 10:00 - ANA PEREZ: No funciona internet en el aula 203",
      "21/11/26 10:03 - 900000001: Se conectó a la red",
    ]);
    assert.ok(candidate);
    assert.equal(candidate.responses[0]?.sender, "900000001");
    assert.equal(candidate.contextOrigin, "SOLUCION_REAL");
  });

  it("Los alias TI configurados se reconocen por nombre completo, teléfono y variantes normalizadas", () => {
    const senderCatalog = catalog();
    for (const alias of [
      "SOPORTE TI", "+51 900 000 001", "900000001", "SOPORTE DOS", "SOPORTE TRES",
    ]) {
      assert.equal(identifySender(alias, senderCatalog).role, "ti", alias);
    }
  });
});
