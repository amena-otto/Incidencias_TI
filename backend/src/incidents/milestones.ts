import type { IncidentStatus, IncidentTimeEventType } from "../db/schema.types.js";

/**
 * Hitos de atención de una incidencia. Son metadatos operativos: no forman
 * parte del clasificador ni alteran sus resultados, reglas o asociaciones.
 */
export type MilestoneFields = {
  status: IncidentStatus;
  firstResponseAt: Date | null;
  attentionStartedAt: Date | null;
  resolvedAt: Date | null;
  closedAt: Date | null;
};

export type MilestonePatch = Partial<Pick<
  MilestoneFields,
  "firstResponseAt" | "attentionStartedAt" | "resolvedAt" | "closedAt"
>>;

/**
 * Calcula los hitos que se derivan de una transición de estado.
 * - `attentionStartedAt` se fija la primera vez que entra en atención.
 * - `resolvedAt` se fija al entrar en `resuelto` (comportamiento ya existente).
 * - `closedAt` se fija al cerrar.
 * Las transiciones no permitidas se validan antes en la ruta, aquí sólo se
 * traducen a marcas de tiempo.
 */
export function statusMilestones(
  current: MilestoneFields,
  next: IncidentStatus,
  at: Date,
): MilestonePatch {
  if (current.status === next) return {};
  const patch: MilestonePatch = {};
  if (next === "en_atencion" && current.attentionStartedAt === null) patch.attentionStartedAt = at;
  if (next === "resuelto") patch.resolvedAt = at;
  if (next === "cerrado") patch.closedAt = at;
  return patch;
}

/** La primera respuesta registrada fija `firstResponseAt` una sola vez. */
export function firstResponseMilestone(
  current: Pick<MilestoneFields, "firstResponseAt">,
  at: Date,
): MilestonePatch {
  return current.firstResponseAt === null ? { firstResponseAt: at } : {};
}

/** Traduce una transición a un tipo de evento auditable de `incident_time_events`. */
export function statusEventType(current: IncidentStatus, next: IncidentStatus): IncidentTimeEventType {
  if (next === "en_atencion") {
    return current === "resuelto" || current === "cerrado" ? "reanudacion" : "inicio";
  }
  if (next === "resuelto") return "resolucion";
  if (next === "cerrado") return "cierre";
  if (next === "pendiente") return current === "descartado" ? "reapertura" : "pausa";
  return "nota";
}
