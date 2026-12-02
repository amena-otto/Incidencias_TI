import type { SenderRole } from "../classifier/v4/senders.js";
import type { RequesterKind } from "../db/schema.types.js";

/** Tipos de solicitante admitidos por la base y por los filtros de la API. */
export const REQUESTER_KINDS = ["docente", "estudiante", "otra_area", "ti", "desconocido"] as const;

/**
 * Traduce el rol calculado por el clasificador V4 al tipo de solicitante que se
 * persiste. Es sólo metadato de trazabilidad: no altera la clasificación ni el
 * contrato del clasificador.
 */
export function requesterKindFromSenderRole(role: SenderRole | null | undefined): RequesterKind {
  switch (role) {
    case "docente": return "docente";
    case "ti": return "ti";
    case "otra_area": return "otra_area";
    default: return "desconocido";
  }
}
