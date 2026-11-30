import type { RequestType } from "../db/schema.types.js";

export type CategorySeed = {
  name: string;
  group: RequestType;
  description: string;
  keywords: string[];
};

/**
 * Catálogo canónico único en el backend. El frontend lo obtiene desde
 * /api/categories y el seed lo persiste en la tabla `categories`.
 */
export const CATEGORY_SEEDS: CategorySeed[] = [
  { name: "TI · Redes e Internet", group: "ti", description: "Conectividad, Wi-Fi e Internet", keywords: ["internet", "wifi", "conexion", "red", "senal"] },
  { name: "TI · Equipos audiovisuales", group: "ti", description: "Proyectores, pantallas, HDMI y audio", keywords: ["proyector", "pantalla", "hdmi", "televisor", "parlante"] },
  { name: "TI · Hardware y periféricos", group: "ti", description: "Laptops, computadoras y periféricos", keywords: ["laptop", "computadora", "teclado", "mouse", "monitor"] },
  { name: "TI · Software y plataformas", group: "ti", description: "Sistemas, plataformas, accesos y correo", keywords: ["plataforma", "sistema", "jaguar", "correo", "password"] },
  { name: "TI · Impresoras", group: "ti", description: "Impresoras, tinta e impresión", keywords: ["impresora", "imprimir", "toner", "tinta"] },
  { name: "Asistencia · Marcación y asistencia", group: "asistencia", description: "Marcación de entrada, salida y asistencia", keywords: ["marcacion", "asistencia", "ingreso", "salida"] },
  { name: "Infraestructura · Electricidad y mantenimiento", group: "infraestructura", description: "Electricidad, tomacorrientes e instalaciones", keywords: ["tomacorriente", "enchufe", "corriente", "electricidad"] },
  { name: "Operaciones · Apertura y acceso a ambientes", group: "operaciones", description: "Apertura de aulas, laboratorios y baños", keywords: ["apertura", "abrir", "laboratorio", "aula", "bano"] },
  { name: "Operaciones · Mobiliario y materiales", group: "operaciones", description: "Sillas, taburetes, materiales y mobiliario", keywords: ["sillas", "taburetes", "materiales", "mobiliario"] },
  { name: "Operaciones · Programación de laboratorios", group: "operaciones", description: "Programación y solicitudes de laboratorios", keywords: ["programacion", "rol", "laboratorio"] },
  { name: "Operaciones · Limpieza y ambiente", group: "operaciones", description: "Limpieza y condiciones del ambiente", keywords: ["limpieza", "ruido", "ambiente"] },
  { name: "Seguridad · Salud y ambiente", group: "seguridad", description: "Riesgos sanitarios y seguridad", keywords: ["mercurio", "zancudos", "dengue", "riesgo"] },
  { name: "Otros · Solicitud de apoyo sin detalle", group: "otros", description: "Solicitudes que requieren revisión manual", keywords: ["apoyo", "ayuda", "solicitud"] },
];

export const CATEGORY_NAMES = CATEGORY_SEEDS.map((category) => category.name);
export const OTHER_CATEGORY = "Otros · Solicitud de apoyo sin detalle";

const PREFIX_GROUP: Array<[string, RequestType]> = [
  ["TI ·", "ti"],
  ["Asistencia ·", "asistencia"],
  ["Infraestructura ·", "infraestructura"],
  ["Operaciones ·", "operaciones"],
  ["Seguridad ·", "seguridad"],
];

export function requestTypeFor(categoryName: string): RequestType {
  for (const [prefix, group] of PREFIX_GROUP) {
    if (categoryName.startsWith(prefix)) return group;
  }
  return "otros";
}
