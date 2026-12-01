import { DICTIONARY_VERSION, type Concept, type DictionarySnapshot } from "./types.js";

const REDES = "TI · Redes e Internet";
const AUDIOVISUALES = "TI · Equipos audiovisuales";
const HARDWARE = "TI · Hardware y periféricos";
const SOFTWARE = "TI · Software y plataformas";
const IMPRESORAS = "TI · Impresoras";
const ASISTENCIA = "Asistencia · Marcación y asistencia";
const ELECTRICIDAD = "Infraestructura · Electricidad y mantenimiento";
const ACCESO = "Operaciones · Apertura y acceso a ambientes";
const MOBILIARIO = "Operaciones · Mobiliario y materiales";
const LABORATORIOS = "Operaciones · Programación de laboratorios";
const LIMPIEZA = "Operaciones · Limpieza y ambiente";
const SEGURIDAD = "Seguridad · Salud y ambiente";
const OTROS = "Otros · Solicitud de apoyo sin detalle";

const UPDATED_AT = "2026-11-28T00:00:00.000Z";

function concept(
  key: string,
  category: string,
  name: string,
  description: string,
  synonyms: string[],
  expressions: string[],
  variants: string[],
  abbreviations: string[],
  related: string[],
  negatives: string[],
  weight: number,
  priority: number,
): Concept {
  return {
    id: `concept-${key}`,
    key,
    category,
    name,
    description,
    synonyms,
    expressions,
    variants,
    abbreviations,
    related,
    negatives,
    weight,
    priority,
    active: true,
    updatedAt: UPDATED_AT,
    version: DICTIONARY_VERSION,
  };
}

/**
 * Diccionario semilla. No contiene frases de un mes concreto: describe
 * conceptos y familias de expresiones que pueden aparecer en cualquier mes.
 */
export const SEED_CONCEPTS: Concept[] = [
  concept(
    "red-sin-conectividad", REDES, "Sin conectividad",
    "Falta de acceso a Internet o a la red institucional.",
    ["internet", "conexion", "conectividad", "red", "wifi", "inalambrico", "inalambrica", "senal", "cobertura", "banda", "intermitencia", "velocidad", "ineficiente", "lenta", "lento", "conectarme", "conectarse"],
    ["no tengo internet", "se cayo la red", "no agarra la red", "sin conexion", "no se conecta", "no hay senal", "sin acceso a la red", "no hay internet", "no carga el internet", "no me conecta", "no tengo wifi", "se cayo el internet", "no hay red", "no navega", "internet muy bajo", "servicio de internet muy bajo"],
    ["no tengo intermet", "no ay wifi", "sin coneccion", "no hay wi fi", "no conecta", "no tengo interne", "no hay senal de wifi", "red lenta"],
    ["wifi", "wi fi", "wi-fi"],
    ["aula", "salon", "laboratorio", "conectar", "conectarme", "conectarse", "conectando", "levanta", "punto", "navegar", "acceso"],
    ["proyector", "impresora", "marcacion", "sillas", "limpieza"],
    5, 10,
  ),
  concept(
    "red-intermitente", REDES, "Conectividad intermitente",
    "La conexión se corta, es lenta o se pierde de forma repetida.",
    ["intermitente", "lenta", "se corta", "cae", "pierde senal"],
    ["el internet se corta seguido", "la conexion es muy lenta", "se pierde la senal", "se desconecta constantemente", "wifi debil"],
    ["se corta el internet", "senal baja", "conexion lenta"],
    [],
    ["aula", "wifi", "red", "internet", "conectividad"],
    ["proyector", "impresora", "electricidad", "mobiliario"],
    4, 8,
  ),
  concept(
    "av-proyeccion", AUDIOVISUALES, "Falla de proyección",
    "El proyector, la pantalla o la señal de video no funcionan.",
    ["proyector", "proyectores", "proyeccion", "proyectar", "proyectando", "proyecta", "retroproyector", "pantalla", "pantallas", "video", "televisor", "televisores", "tv", "hdmi", "control remoto", "parlante", "parlantes", "sonido", "audio", "imagen", "cable", "vga"],
    ["el proyector no funciona", "no proyecta", "no se ve la pantalla", "falla el retroproyector", "no sale imagen", "no enciende el proyector", "no se ve nada", "no hay imagen", "no da imagen", "no se escucha", "el control no funciona", "no funciona el tv", "la pantalla esta en blanco", "no hay sonido", "no se ve el video", "ayudarme a proyectar", "apoyo con el proyector", "dificultad con el televisor"],
    ["proyektor", "retroptoyecyor", "no proyekta", "pantalla en blanco", "no prende el proyector", "el tv no enciende"],
    ["tv", "hdmi", "televisor", "proyector"],
    ["hdmi", "cable", "aula", "salon", "computadora", "laptop", "control remoto", "imagen", "entra"],
    ["internet", "impresora", "sillas", "marcacion"],
    5, 10,
  ),
  concept(
    "av-hdmi-audio", AUDIOVISUALES, "Video o audio por HDMI",
    "Problemas con el cable HDMI, la entrada de video o el sonido.",
    ["hdmi", "cable", "audio", "sonido", "parlante"],
    ["no suena el proyector", "falla el cable hdmi", "no se ve por hdmi", "sin audio en la pantalla", "el parlante no suena"],
    ["no suena", "cable hdmi suelto"],
    ["hdmi", "tv"],
    ["proyector", "pantalla", "cable", "conector", "salon"],
    ["internet", "impresora", "limpieza", "marcacion"],
    4, 9,
  ),
  concept(
    "hw-equipo-no-enciende", HARDWARE, "Equipo que no enciende",
    "Una laptop, computadora o equipo no arranca o se apaga.",
    ["laptop", "laptops", "computadora", "computadoras", "pc", "equipo", "equipos", "encender", "enciende", "prende", "arranca", "portatil", "computo", "cargador", "cargadores", "bateria", "baterias", "cpu"],
    ["la laptop no enciende", "el equipo no arranca", "la computadora no prende", "se apaga sola", "no boots", "la laptop no funciona", "no enciende", "no prende", "no arranca", "se apaga", "no carga", "el monitor no da imagen", "el teclado no responde", "inconvenientes con la laptop", "problemas con laptop", "cambio de laptop"],
    ["mi kaptop no enciende", "la compu no prende", "el pc no enciende", "lap top no funciona", "kaptop"],
    ["pc", "compu"],
    ["aula", "laboratorio", "cargador", "bateria", "monitor", "teclado", "apaga", "abre", "plataforma"],
    ["proyector", "internet", "impresora", "marcacion"],
    5, 10,
  ),
  concept(
    "hw-perifericos", HARDWARE, "Periféricos y monitor",
    "Fallas de teclado, mouse, monitor u otros dispositivos conectados.",
    ["teclado", "mouse", "raton", "monitor", "periferico", "dispositivo"],
    ["no funciona el teclado", "el mouse no responde", "el monitor no muestra imagen", "falla un periferico"],
    ["teclado dañado", "mouse sin respuesta"],
    [],
    ["laptop", "computadora", "pc", "cable", "aula", "cursor"],
    ["proyector", "internet", "impresora", "sillas"],
    4, 8,
  ),
  concept(
    "sw-acceso-plataforma", SOFTWARE, "Acceso a sistemas y plataformas",
    "El usuario no puede entrar a una plataforma institucional o al correo.",
    ["plataforma", "sistema", "jaguar", "correo", "buzon", "password", "clave", "contrasena", "usuario", "evaluacion", "evaluaciones", "aula virtual", "enlace", "link", "matricula", "intranet", "acceso", "navegador"],
    ["no puedo entrar a la plataforma", "falla el acceso al sistema", "no puedo abrir mi correo", "no acepta mi password", "no puedo ingresar a jaguar", "no puedo ingresar en el jaguar", "no puedo entrar a las evaluaciones", "el link no abre", "no puedo acceder", "no me permite ingresar", "no puedo ingresar", "no me deja ingresar", "no puedo entrar", "clave incorrecta", "no reconoce mi usuario", "el sistema no carga", "no abre la plataforma", "no encuentro link", "no me aparece el link", "evaluaciones cerradas"],
    ["no ingreso a jaguar", "clave no funciona", "correo institucional no abre", "no carga jaguar", "no abre el link", "no encuentro el link"],
    ["sjs"],
    ["usuario", "clave", "password", "correo", "buzon", "correo electronico", "evaluaciones", "sistema", "plataforma", "abrir"],
    ["laboratorio cerrado", "internet", "proyector", "sillas", "aula cerrada"],
    5, 10,
  ),
  concept(
    "sw-rendimiento", SOFTWARE, "Sistema lento o con error",
    "Una aplicación institucional presenta errores o rendimiento deficiente.",
    ["error", "lento", "se traba", "no guarda", "aplicacion"],
    ["el sistema se traba", "la plataforma es muy lenta", "no guarda el registro", "sale error al ingresar"],
    ["sale un error", "sistema trabado"],
    [],
    ["plataforma", "sistema", "jaguar", "correo", "evaluaciones"],
    ["internet", "proyector", "impresora", "marcacion"],
    3, 7,
  ),
  concept(
    "imp-impresion", IMPRESORAS, "Impresión fallida",
    "La impresora no imprime, se atora o falla el trabajo de impresión.",
    ["impresora", "impresoras", "imprimir", "impresion", "toner", "tinta"],
    ["la impresora no imprime", "no sale la impresion", "la impresora se atoro", "no puedo imprimir", "se acabo el toner", "no hay tinta"],
    ["emprenta no imprime", "sin tinta", "no imprime"],
    [],
    ["impresion", "toner", "tinta", "papel", "aula", "oficina", "pasillo", "hojas", "blanco"],
    ["proyector", "internet", "laptop", "marcacion"],
    5, 10,
  ),
  concept(
    "asist-marcacion", ASISTENCIA, "Marcación de ingreso o salida",
    "No se pudo registrar la marcación de entrada o salida.",
    ["marcacion", "asistencia", "ingreso", "entrada", "salida", "fichaje", "firmar", "marcar", "marcaje", "tardanza", "registrar", "finalizar", "cierre"],
    ["no pude marcar mi ingreso", "no registra mi salida", "falla la marcacion", "no puedo firmar la asistencia", "no aparece mi ingreso", "me falto marcar", "no registre mi entrada", "no pude registrar mi salida", "me quede sin marcar", "regularizar marcacion", "no aparece mi marcacion", "marcacion por tardanza", "necesito marcar mi salida", "apoyo para marcar mi salida", "no pude marcar mi salida", "no pude marcar mi entrada", "finalizar mi clase", "finalizar clase", "finalizar la clase", "no me sale finalizar", "no aparece finalizar", "cerrar mi asistencia", "cerrar asistencia", "avanzar a cerrar", "no avance a cerrar", "no logre cerrar", "tomar en cuenta mi salida", "considerar mi salida", "dejo constancia", "se me paso mi hora de marcar", "no marco mi salida", "no marco mi entrada", "no marque salida", "no marque entrada"],
    ["no pude marcar", "marcaje no funciona", "no firmo salida", "marcaccion", "no marco mi salida", "falto mi marcacion", "no avance a cerrar", "no me sale el recuadro"],
    ["marcaje", "marcaccion"],
    ["ingreso", "salida", "asistencia", "reloj", "sistema", "regularizar", "hoy"],
    ["internet", "proyector", "impresora", "sillas"],
    4, 8,
  ),
  concept(
    "infra-corriente", ELECTRICIDAD, "Falta de energía eléctrica",
    "No hay corriente, el tomacorriente falla o hay problemas de instalación.",
    ["corriente", "electricidad", "tomacorriente", "enchufe", "energia", "luz"],
    ["no hay corriente en el aula", "no funciona el tomacorriente", "se corto la luz", "no hay energia", "el enchufe no da corriente"],
    ["sin corriente", "no hay luz", "toma corriente malo"],
    [],
    ["aula", "salon", "laboratorio", "cable", "laptop", "proyector", "corto", "energia"],
    ["internet", "impresora", "marcacion", "limpieza"],
    4, 8,
  ),
  concept(
    "op-apertura", ACCESO, "Apertura de ambientes",
    "Se solicita abrir un aula, laboratorio u otro ambiente.",
    ["apertura", "laboratorio", "llave", "cerrada", "cerrado"],
    ["el aula esta cerrada", "necesito que abran el laboratorio", "no puedo entrar al salon", "solicito apertura del aula"],
    ["abrir el lab", "aula cerrada", "no puedo ingresar al laboratorio", "aperturar", "apertura del laboratorio"],
    ["lab", "aperturar"],
    ["aula", "salon", "laboratorio", "llave", "cerrado", "acceso", "ambiente"],
    ["internet", "proyector", "impresora", "plataforma"],
    4, 8,
  ),
  concept(
    "op-mobiliario", MOBILIARIO, "Mobiliario y materiales",
    "Faltan sillas, taburetes, materiales u otros bienes del ambiente.",
    ["sillas", "silla", "asientos", "asiento", "taburetes", "taburete", "mobiliario", "material", "materiales", "insumo", "insumos", "mesas", "mesa", "biopacks", "biopack", "utiles", "material educativo", "cuadernos", "lapices", "escritorios", "logistica", "administrativo", "documentos"],
    ["faltan sillas en el aula", "no hay taburetes", "hace falta material", "faltan mesas", "faltan biopacks", "no hay insumos", "faltan utiles", "hace falta material educativo", "solicito materiales", "requiero insumos", "tramite administrativo", "solicitud de documentos"],
    ["falta sillas", "sin sillas", "faltan biopack", "no hay materiales"],
    [],
    ["aula", "salon", "laboratorio", "materiales", "mobiliario", "asientos", "estudiantes"],
    ["internet", "proyector", "impresora", "marcacion"],
    4, 7,
  ),
  concept(
    "op-programacion", LABORATORIOS, "Programación de laboratorios",
    "Solicitud de uso, programación o reserva de laboratorios.",
    ["programacion", "reserva", "laboratorio", "horario", "rol", "espacio", "computo"],
    ["solicito programacion de laboratorio", "necesito reservar el laboratorio", "requiero horario de laboratorio", "pido el rol de laboratorio", "solicitud de laboratorio", "solicitud de laboratorios", "envio mi solicitud de laboratorio", "enviar solicitud de laboratorio"],
    ["reservar lab", "programar laboratorio"],
    ["lab"],
    ["laboratorio", "horario", "reserva", "programacion", "clase", "computo", "espacio"],
    ["internet", "proyector", "impresora", "sillas"],
    3, 7,
  ),
  concept(
    "op-limpieza", LIMPIEZA, "Limpieza y ambiente",
    "Condiciones de limpieza, ruido o ambiente inadecuado.",
    ["limpieza", "ruido", "ambiente", "suciedad", "basura", "ventilador", "trapear", "barrer", "desinfectar", "aseo"],
    ["falta limpieza en el aula", "hay mucho ruido", "el ambiente esta sucio", "no recogieron la basura", "solicito limpieza", "falta aseo", "el aula esta sucia"],
    ["sin limpieza", "mucho ruido", "no hay limpieza"],
    [],
    ["aula", "salon", "ambiente", "clase", "pasillo", "evento"],
    ["internet", "proyector", "impresora", "marcacion"],
    3, 6,
  ),
  concept(
    "seg-riesgo", SEGURIDAD, "Riesgo sanitario o de seguridad",
    "Situaciones que representan riesgo para la salud o la seguridad.",
    ["mercurio", "dengue", "zancudos", "riesgo", "seguridad", "derrame", "olor", "gas", "humo"],
    ["hay derrame de mercurio", "hay riesgo de dengue", "hay muchos zancudos", "hay una situacion de riesgo"],
    ["derrame de mercurio", "muchos zancudos"],
    [],
    ["mercurio", "dengue", "zancudos", "riesgo", "salud", "seguridad", "aula", "gas", "olor", "humo"],
    ["internet", "proyector", "impresora", "sillas"],
    5, 9,
  ),
  concept(
    "otros-apoyo-generico", OTROS, "Apoyo sin detalle",
    "Solicitud genérica de ayuda que requiere revisión humana.",
    ["apoyo", "ayuda", "colaboracion"],
    ["necesito apoyo", "requiero ayuda", "solicito su apoyo", "pido colaboracion"],
    ["nesecito ayuda", "pidoo apoyo"],
    [],
    ["urgente", "aula", "salon"],
    ["internet", "wifi", "proyector", "laptop", "impresora", "jaguar", "marcacion", "sillas", "corriente", "mercurio"],
    1, 1,
  ),
];

export function seedDictionary(): DictionarySnapshot {
  return {
    version: DICTIONARY_VERSION,
    concepts: SEED_CONCEPTS.map((entry) => ({ ...entry })),
    source: "memoria",
  };
}
