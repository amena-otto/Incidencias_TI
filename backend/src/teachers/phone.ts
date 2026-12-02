import { z } from "zod";

const E164 = /^\+[1-9]\d{7,14}$/;

/** Normaliza celulares peruanos a E.164 sin descartar prefijos desconocidos. */
export function normalizeWhatsAppPhone(value: string): string {
  const input = value.trim();
  if (!input || !/^\+?[\d\s().-]+$/.test(input)) {
    throw new Error("Ingresa un número telefónico válido.");
  }
  const digits = input.replace(/\D/g, "");
  let e164: string;
  if (input.startsWith("+")) {
    e164 = `+${digits}`;
  } else if (digits.length === 9 && digits.startsWith("9")) {
    e164 = `+51${digits}`;
  } else if (digits.length === 11 && digits.startsWith("51") && digits[2] === "9") {
    e164 = `+${digits}`;
  } else {
    throw new Error("Usa un celular peruano de 9 dígitos o incluye el prefijo internacional, por ejemplo +51987654321.");
  }
  if (!E164.test(e164) || e164.startsWith("+510") || (e164.startsWith("+51") && (digits.length !== 9 && digits.length !== 11))) {
    throw new Error("El número no tiene un formato E.164 válido.");
  }
  return e164;
}

export const phoneInputSchema = z.string().trim().min(1).max(40).superRefine((value, context) => {
  try {
    normalizeWhatsAppPhone(value);
  } catch (error) {
    context.addIssue({ code: "custom", message: error instanceof Error ? error.message : "Número inválido." });
  }
});
