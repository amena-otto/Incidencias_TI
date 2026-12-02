import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { REQUESTER_KINDS, requesterKindFromSenderRole } from "./requester.js";

describe("Tipo de solicitante", () => {
  it("traduce los roles del clasificador sin inferir roles nuevos", () => {
    assert.equal(requesterKindFromSenderRole("docente"), "docente");
    assert.equal(requesterKindFromSenderRole("ti"), "ti");
    assert.equal(requesterKindFromSenderRole("otra_area"), "otra_area");
    assert.equal(requesterKindFromSenderRole("desconocido"), "desconocido");
  });

  it("trata un rol ausente como desconocido", () => {
    assert.equal(requesterKindFromSenderRole(undefined), "desconocido");
    assert.equal(requesterKindFromSenderRole(null), "desconocido");
  });

  it("expone la lista canónica usada por filtros y validación", () => {
    assert.deepEqual([...REQUESTER_KINDS], ["docente", "estudiante", "otra_area", "ti", "desconocido"]);
  });
});
