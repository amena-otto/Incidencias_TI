import { TEMPLATE_CATALOG_VERSION, type ContextTemplate, type TemplateCatalog } from "./types.js";

const UPDATED_AT = "2026-11-28T00:00:00.000Z";

export const OTHER_CATEGORY_TEMPLATE = "Solicitud de apoyo registrada para revisión.";

/**
 * Catálogo semilla: valores iniciales del catálogo configurable.
 * El clasificador nunca contiene estos textos escritos en su lógica: los lee
 * del catálogo, que puede editarse desde la API y persistirse en app_settings.
 * Este módulo no importa la base de datos para poder usarse en evaluaciones.
 */
export const SEED_TEMPLATES: ContextTemplate[] = [
  {
    key: "red", category: "TI · Redes e Internet", direction: null,
    text: "Solicitud de conectividad registrada para seguimiento", active: true,
    updatedAt: UPDATED_AT, version: TEMPLATE_CATALOG_VERSION,
  },
  {
    key: "audiovisuales", category: "TI · Equipos audiovisuales", direction: null,
    text: "Solicitud relacionada con proyección registrada para seguimiento", active: true,
    updatedAt: UPDATED_AT, version: TEMPLATE_CATALOG_VERSION,
  },
  {
    key: "hardware", category: "TI · Hardware y periféricos", direction: null,
    text: "Solicitud de revisión de equipo registrada para seguimiento", active: true,
    updatedAt: UPDATED_AT, version: TEMPLATE_CATALOG_VERSION,
  },
  {
    key: "software", category: "TI · Software y plataformas", direction: null,
    text: "Solicitud de acceso a la plataforma institucional registrada para seguimiento", active: true,
    updatedAt: UPDATED_AT, version: TEMPLATE_CATALOG_VERSION,
  },
  {
    key: "impresoras", category: "TI · Impresoras", direction: null,
    text: "Solicitud de impresión registrada para seguimiento", active: true,
    updatedAt: UPDATED_AT, version: TEMPLATE_CATALOG_VERSION,
  },
  {
    key: "marcacion_entrada", category: "Asistencia · Marcación y asistencia", direction: "entrada",
    text: "Solicitud de regularización de marcación de entrada registrada", active: true,
    updatedAt: UPDATED_AT, version: TEMPLATE_CATALOG_VERSION,
  },
  {
    key: "marcacion_salida", category: "Asistencia · Marcación y asistencia", direction: "salida",
    text: "Solicitud de regularización de marcación de salida registrada", active: true,
    updatedAt: UPDATED_AT, version: TEMPLATE_CATALOG_VERSION,
  },
  {
    key: "electricidad", category: "Infraestructura · Electricidad y mantenimiento", direction: null,
    text: "Solicitud sobre suministro eléctrico registrada para seguimiento", active: true,
    updatedAt: UPDATED_AT, version: TEMPLATE_CATALOG_VERSION,
  },
  {
    key: "apertura", category: "Operaciones · Apertura y acceso a ambientes", direction: null,
    text: "Solicitud de apertura del ambiente registrada para seguimiento", active: true,
    updatedAt: UPDATED_AT, version: TEMPLATE_CATALOG_VERSION,
  },
  {
    key: "mobiliario", category: "Operaciones · Mobiliario y materiales", direction: null,
    text: "Solicitud de mobiliario registrada para seguimiento", active: true,
    updatedAt: UPDATED_AT, version: TEMPLATE_CATALOG_VERSION,
  },
  {
    key: "laboratorios", category: "Operaciones · Programación de laboratorios", direction: null,
    text: "Solicitud de programación de laboratorio registrada para seguimiento", active: true,
    updatedAt: UPDATED_AT, version: TEMPLATE_CATALOG_VERSION,
  },
  {
    key: "limpieza", category: "Operaciones · Limpieza y ambiente", direction: null,
    text: "Solicitud sobre limpieza del ambiente registrada para seguimiento", active: true,
    updatedAt: UPDATED_AT, version: TEMPLATE_CATALOG_VERSION,
  },
  {
    key: "seguridad", category: "Seguridad · Salud y ambiente", direction: null,
    text: "Solicitud sobre condición de seguridad registrada para seguimiento", active: true,
    updatedAt: UPDATED_AT, version: TEMPLATE_CATALOG_VERSION,
  },
  {
    key: "apoyo", category: "Otros · Solicitud de apoyo sin detalle", direction: null,
    text: OTHER_CATEGORY_TEMPLATE, active: true,
    updatedAt: UPDATED_AT, version: TEMPLATE_CATALOG_VERSION,
  },
];

export function seedTemplates(): TemplateCatalog {
  return {
    version: TEMPLATE_CATALOG_VERSION,
    templates: SEED_TEMPLATES.map((template) => ({ ...template })),
    source: "memoria",
  };
}

/** Dirección de marcación derivada del reporte; no usa frases de un mes concreto. */
export function marcacionDirection(text: string): "entrada" | "salida" | null {
  const value = text.toLocaleLowerCase("es");
  const salida = /\b(?:salida|firmar\s+mi\s+salida|marcar\s+(?:mi\s+)?salida|registrar\s+(?:mi\s+)?salida)\b/.test(value);
  const entrada = /\b(?:entrada|ingreso|firmar\s+mi\s+ingreso|marcar\s+(?:mi\s+)?(?:entrada|ingreso)|registrar\s+(?:mi\s+)?(?:entrada|ingreso))\b/.test(value);
  if (salida && !entrada) return "salida";
  if (entrada && !salida) return "entrada";
  return null;
}

/** Busca la plantilla activa de la categoría; la dirección desempata marcación. */
export function selectTemplate(
  catalog: TemplateCatalog,
  category: string,
  direction: "entrada" | "salida" | null = null,
): ContextTemplate | null {
  const active = catalog.templates.filter((template) => template.active && template.category === category);
  if (direction) {
    const directed = active.find((template) => template.direction === direction);
    if (directed) return directed;
  }
  return active.find((template) => template.direction === null) ?? null;
}
