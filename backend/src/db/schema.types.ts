export type RequestType = "ti" | "asistencia" | "operaciones" | "infraestructura" | "seguridad" | "otros";
export type IncidentStatus = "pendiente" | "en_atencion" | "resuelto" | "cerrado" | "descartado";
export type Confidence = "alta" | "media" | "baja";
export type Role = "admin" | "tecnico" | "consulta";
export type RequesterKind = "docente" | "estudiante" | "otra_area" | "ti" | "desconocido";
export type IncidentOrigin = "importacion" | "manual" | "api";
export type IncidentTimeEventType =
  | "creacion" | "asignacion" | "inicio" | "pausa" | "reanudacion"
  | "resolucion" | "cierre" | "reapertura" | "nota";
