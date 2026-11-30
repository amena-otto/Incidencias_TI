import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { hashPassword, verifyPassword } from "./password.js";

const VALID_PASSWORD = "Clave de prueba 2026";

describe("Contraseñas", () => {
  it("verifica una contraseña válida contra su hash", async () => {
    const hash = await hashPassword(VALID_PASSWORD);
    assert.notEqual(hash, VALID_PASSWORD);
    assert.match(hash, /^\$2[aby]\$/);
    assert.equal(await verifyPassword(VALID_PASSWORD, hash), true);
    assert.equal(await verifyPassword("Clave incorrecta 2026", hash), false);
  });

  it("usa sal aleatoria para contraseñas iguales", async () => {
    const first = await hashPassword(VALID_PASSWORD);
    const second = await hashPassword(VALID_PASSWORD);
    assert.notEqual(first, second);
  });

  it("rechaza contraseñas cortas y hashes ausentes", async () => {
    await assert.rejects(hashPassword("corto"), /al menos 12 caracteres/);
    assert.equal(await verifyPassword(VALID_PASSWORD, null), false);
  });
});
