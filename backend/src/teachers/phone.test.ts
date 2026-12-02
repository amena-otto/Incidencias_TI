import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildSenderCatalog, identifySender } from "../classifier/v4/senders.js";
import { normalizeWhatsAppPhone } from "./phone.js";

describe("Teléfonos de WhatsApp", () => {
  it("normaliza variaciones peruanas equivalentes sin alterar números distintos", () => {
    assert.equal(normalizeWhatsAppPhone("987654321"), "+51987654321");
    assert.equal(normalizeWhatsAppPhone("+51 987 654 321"), "+51987654321");
    assert.equal(normalizeWhatsAppPhone("51987654321"), "+51987654321");
    assert.equal(normalizeWhatsAppPhone("987654322"), "+51987654322");
  });

  it("rechaza prefijos o ceros locales no validados", () => {
    assert.throws(() => normalizeWhatsAppPhone("0987654321"));
    assert.throws(() => normalizeWhatsAppPhone("123456789"));
    assert.throws(() => normalizeWhatsAppPhone("987-ABC-321"));
  });

  it("reconoce número principal y secundario activos y no identifica remitentes desconocidos", () => {
    const catalog = buildSenderCatalog({
      teachers: [{ id: "teacher-1", fullName: "Ana Pérez", normalizedName: "ana perez" }],
      teacherPhones: [
        { teacherId: "teacher-1", normalizedNumber: "+51987654321" },
        { teacherId: "teacher-1", normalizedNumber: "+51987654322" },
      ],
    });
    assert.equal(identifySender("987654321", catalog).teacherId, "teacher-1");
    assert.equal(identifySender("+51 987 654 322", catalog).teacherId, "teacher-1");
    assert.equal(identifySender("987654323", catalog).role, "desconocido");
  });

  it("prioriza remitente TI y vincula el número exacto a su docente propietario", () => {
    const catalog = buildSenderCatalog({
      teachers: [
        { id: "teacher-1", fullName: "Ana Pérez", normalizedName: "ana perez" },
        { id: "teacher-2", fullName: "Luis Díaz", normalizedName: "luis diaz" },
      ],
      teacherPhones: [{ teacherId: "teacher-2", normalizedNumber: "+51987654321" }],
      tiAliases: ["900 000 001"],
    });
    assert.equal(identifySender("900 000 001", catalog).role, "ti");
    assert.equal(identifySender("51987654321", catalog).teacherId, "teacher-2");
  });

  it("conserva el número anterior como histórico y sólo reconoce el nuevo activo", () => {
    const catalogAfterChange = buildSenderCatalog({
      teachers: [{ id: "teacher-1", fullName: "Ana Pérez", normalizedName: "ana perez" }],
      teacherPhones: [{ teacherId: "teacher-1", normalizedNumber: "+51987654322" }],
    });
    assert.equal(identifySender("+51 987 654 322", catalogAfterChange).teacherId, "teacher-1");
    assert.equal(identifySender("+51 987 654 321", catalogAfterChange).role, "desconocido");
  });
});
