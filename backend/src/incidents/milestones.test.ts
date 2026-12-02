import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  firstResponseMilestone, statusEventType, statusMilestones, type MilestoneFields,
} from "./milestones.js";

const AT = new Date("2026-12-02T15:00:00.000Z");

function current(patch: Partial<MilestoneFields> = {}): MilestoneFields {
  return {
    status: "pendiente",
    firstResponseAt: null,
    attentionStartedAt: null,
    resolvedAt: null,
    closedAt: null,
    ...patch,
  };
}

describe("Hitos de atención", () => {
  it("fija atención, resolución y cierre en sus transiciones", () => {
    assert.deepEqual(statusMilestones(current(), "en_atencion", AT), { attentionStartedAt: AT });
    assert.deepEqual(statusMilestones(current({ status: "en_atencion" }), "resuelto", AT), { resolvedAt: AT });
    assert.deepEqual(statusMilestones(current({ status: "resuelto" }), "cerrado", AT), { closedAt: AT });
  });

  it("no sobrescribe el inicio de atención ni cambia hitos sin transición", () => {
    const started = new Date("2026-12-01T09:00:00.000Z");
    assert.deepEqual(
      statusMilestones(current({ status: "en_atencion", attentionStartedAt: started }), "en_atencion", AT),
      {},
    );
    assert.deepEqual(
      statusMilestones(current({ status: "resuelto", attentionStartedAt: started }), "en_atencion", AT),
      {},
    );
    assert.deepEqual(statusMilestones(current({ status: "en_atencion" }), "pendiente", AT), {});
  });

  it("fija la primera respuesta una sola vez", () => {
    assert.deepEqual(firstResponseMilestone({ firstResponseAt: null }, AT), { firstResponseAt: AT });
    assert.deepEqual(firstResponseMilestone({ firstResponseAt: new Date("2026-12-01T10:00:00.000Z") }, AT), {});
  });

  it("traduce cada transición a un evento auditable", () => {
    assert.equal(statusEventType("pendiente", "en_atencion"), "inicio");
    assert.equal(statusEventType("resuelto", "en_atencion"), "reanudacion");
    assert.equal(statusEventType("en_atencion", "resuelto"), "resolucion");
    assert.equal(statusEventType("resuelto", "cerrado"), "cierre");
    assert.equal(statusEventType("en_atencion", "pendiente"), "pausa");
    assert.equal(statusEventType("descartado", "pendiente"), "reapertura");
    assert.equal(statusEventType("pendiente", "descartado"), "nota");
  });
});
