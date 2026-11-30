import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { normalize } from "../lib/text.js";
import { matchTeacher, type AliasRecord, type TeacherRecord } from "./matching.js";

function teacher(id: string, fullName: string): TeacherRecord {
  return { id, fullName, normalizedName: normalize(fullName) };
}

describe("Coincidencia de docentes", () => {
  it("enlaza automáticamente un nombre exacto", () => {
    const result = matchTeacher("Ana Pérez", [teacher("t-1", "Ana Pérez")], []);
    assert.equal(result.suggestion?.teacherId, "t-1");
    assert.equal(result.suggestion?.method, "exacto");
    assert.equal(result.autoLink, true);
    assert.equal(result.ambiguous, false);
  });

  it("enlaza automáticamente un alias configurado", () => {
    const aliases: AliasRecord[] = [{
      teacherId: "t-1",
      alias: "La profe Ana",
      normalizedAlias: normalize("La profe Ana"),
    }];
    const result = matchTeacher("La profe Ana", [teacher("t-1", "Ana Pérez")], aliases);
    assert.equal(result.suggestion?.teacherId, "t-1");
    assert.equal(result.suggestion?.method, "alias");
    assert.equal(result.autoLink, true);
  });

  it("no enlaza automáticamente coincidencias ambiguas", () => {
    const teachers = [teacher("t-1", "Juan Carlos Pérez"), teacher("t-2", "Juan Carlos Perez")];
    const result = matchTeacher("Juan Carlos Pérez", teachers, []);
    assert.equal(result.ambiguous, true);
    assert.equal(result.autoLink, false);
    assert.ok(result.suggestions.length >= 2);
    assert.notEqual(result.suggestions[0].teacherId, result.suggestions[1].teacherId);
  });

  it("sólo sugiere coincidencias aproximadas", () => {
    const result = matchTeacher("Ana Pirez", [teacher("t-1", "Ana Pérez")], []);
    assert.equal(result.suggestion?.method, "aproximado");
    assert.equal(result.autoLink, false);
    assert.match(result.explanation, /Coincidencia aproximado/);
  });

  it("conserva el nombre original cuando no hay coincidencia", () => {
    assert.equal(matchTeacher("", [teacher("t-1", "Ana Pérez")], []).suggestion, null);
    const result = matchTeacher("Zzzqqq Nadie", [teacher("t-1", "Ana Pérez")], []);
    assert.equal(result.suggestion, null);
    assert.equal(result.autoLink, false);
    assert.match(result.explanation, /conservar el nombre original/);
  });
});
