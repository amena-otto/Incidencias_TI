import type { Msg } from "../importer/whatsapp.js";
import type { Confidence, RequestType } from "../db/schema.types.js";
import { canonicalize, normalize } from "../lib/text.js";
import { CATEGORY_NAMES, OTHER_CATEGORY, requestTypeFor } from "./categories.js";
import { detectRole, type MessageRole } from "./message-kind.js";
import { correlate, type Correlation } from "./context.js";
import { analyzeTiScope, type ScopeStatus, type TiScope } from "./ti-scope.js";
import { identifySender, type SenderCatalog } from "./v4/senders.js";

export type Candidate = {
  id: string;
  position: number;
  date: string;
  time: string;
  requesterName: string;
  originalMessage: string;
  /** Fragmentos originales que formaron la solicitud agrupada. */
  fragments?: Array<{ id: string; position: number; date: string; time: string; sender: string; text: string }>;
  categoryLabel: string;
  /** Etiqueta amigable de sólo lectura; no se persiste ni reemplaza la categoría canónica. */
  displayCategoryLabel?: string;
  requestType: RequestType;
  contextualization: string;
  /** Trazabilidad del texto de contexto (sólo V4; V3 conserva su contrato). */
  contextOrigin?: "SOLUCION_REAL" | "CONTEXTO_REAL" | "PLANTILLA_GENERICA" | "REVISION_MANUAL";
  contextTemplateId?: string | null;
  confidence: Confidence;
  explanation: string;
  matchedCategories: string[];
  ambiguous: boolean;
  role: MessageRole;
  suggestedStatus: "pendiente" | "en_atencion" | "resuelto";
  responses: Correlation["responses"];
  associationUncertain: boolean;
  selected: boolean;
  reason: string;
  scope: TiScope;
  inclusionStatus: ScopeStatus;
  inclusionReason: string;
  excluded: boolean;
};

type WeightedPattern = [pattern: RegExp, weight: number];
type Rule = { category: string; patterns: WeightedPattern[]; negatives?: RegExp[] };

/**
 * Reglas V3. La puntuación representa fuerza de evidencia heurística,
 * no probabilidad estadística. Las expresiones se evalúan sobre texto canónico
 * (sin tildes, con sinónimos y errores ortográficos frecuentes corregidos).
 */
const RULES: Rule[] = [
  {
    category: "TI · Redes e Internet",
    patterns: [
      [/\b(?:no tengo|no hay|sin)\s+(?:conexion|internet|wifi|senal|cobertura)\b/, 4],
      [/\b(?:internet|wifi|conexion|red|conectividad)\b.{0,55}\b(?:no funciona|falla|fallas|lento|intermitente|inestable|no sirve|muy bajo)\b/, 4],
      [/\b(?:problemas?|dificultad|fallas?)\b.{0,40}\b(?:internet|wifi|red|conexion|conectividad)\b/, 3],
      [/\bno puedo conect(?:ar|arme)\b/, 3],
      // "Solicito apoyo para conectarme al Internet aula 203" es una falla concreta.
      [/\b(?:conectarme|conectarse|conectar)\b.{0,35}\b(?:internet|wifi|red)\b/, 4],
      [/\b(?:internet|wifi|red)\b.{0,40}\b(?:aula|salon|laboratorio|pabellon)\b/, 3],
    ],
  },
  {
    category: "TI · Equipos audiovisuales",
    patterns: [
      [/\b(?:no funciona|no enciende|falla|fallando|problemas?|dificultad)\b.{0,40}\b(?:proyector|pantalla|televisor|tv|hdmi|parlante|audio)\b/, 4],
      [/\b(?:proyector|pantalla|televisor|hdmi|parlante|proyeccion)\b.{0,45}\b(?:no funciona|no enciende|falla|no se puede|no hay)\b/, 4],
      [/\bapoyo en (?:el )?aula\b.{0,30}\bproblemas? (?:con|de)\b.{0,20}\bproyector\b/, 4],
      [/\b(?:falta|necesito|solicito)\b.{0,30}\b(?:control remoto|cable hdmi|parlante)\b/, 3],
    ],
  },
  {
    category: "TI · Hardware y periféricos",
    patterns: [
      [/\b(?:no enciende|no funciona|presenta fallas|fallando|no responde)\b.{0,40}\b(?:laptop|computadora|teclado|mouse|monitor|equipo)\b/, 4],
      [/\b(?:laptop|computadora|teclado|mouse|monitor)\b.{0,40}\b(?:no enciende|no funciona|falla|no responde|revision|cambio)\b/, 4],
      [/\b(?:cambio|cambiar|reemplazo)\s+(?:de\s+)?laptop\b/, 3],
    ],
  },
  {
    category: "TI · Software y plataformas",
    patterns: [
      [/\bno puedo (?:ingresar|entrar|acceder) (?:a |al |la )?(?:jaguar|plataforma|sistema|correo|evaluacion)\b/, 4],
      [/\bno puedo ingresar\b.{0,35}\bjaguar\b/, 4],
      [/\b(?:jaguar|plataforma|sistema|correo institucional|evaluaciones?)\b.{0,50}\b(?:no funciona|no puedo|no permite|cerradas?|bloqueadas?|fallas?|no aparece|no encuentro)\b/, 4],
      [/\bevaluaciones?\b.{0,30}\b(?:cerradas?|no habilitadas?)\b/, 3],
    ],
    // Evita que "no puedo ingresar" sin plataforma se vuelva software automáticamente.
    negatives: [/\b(?:aula|laboratorio|bano|salida|marcacion|silla|proyector|cerrado)\b/],
  },
  {
    category: "TI · Impresoras",
    patterns: [
      [/\b(?:impresora|imprimir|impresion|tinta|toner)\b.{0,45}\b(?:no funciona|no imprime|atascado|falla|problema)\b/, 4],
      [/\b(?:problemas?|fallas?)\b.{0,25}\b(?:impresora|impresion)\b/, 3],
    ],
  },
  {
    category: "Asistencia · Marcación y asistencia",
    patterns: [
      [/\bno puedo marcar\b/, 4],
      [/\bno (?:marque|logre|pude|puedo) (?:mi )?(?:firmar|marcar)\b.{0,25}\b(?:salida|ingreso|entrada)\b/, 4],
      [/\bno pude marcacion (?:mi )?(?:salida|ingreso|entrada)\b/, 4],
      [/\bno (?:logre|pude) marcacion (?:mi )?(?:salida|ingreso)\b/, 4],
      [/\bno aparece (?:la opcion|el boton)\b.{0,30}\b(?:salida|marcar)\b/, 3],
      [/\bproblemas? (?:para|con) (?:marcar|marcacion|asistencia)\b/, 3],
      [/\bno figura\b.{0,30}\b(?:marcacion|ingreso|asistencia|salida)\b/, 3],
    ],
  },
  {
    category: "Infraestructura · Electricidad y mantenimiento",
    patterns: [
      [/\b(?:tomacorriente|enchufe|corriente|electricidad|luz|iluminacion)\b.{0,50}\b(?:no funciona|falla|no hay|problema|cambio|revision)\b/, 4],
      [/\b(?:no hay|sin|no funciona|falla|problema)\b.{0,50}\b(?:tomacorriente|enchufe|corriente|electricidad|luz|iluminacion)\b/, 4],
      [/\b(?:ventilador|escritorio|mobiliario)\b.{0,35}\b(?:roto|danado|cambio|reparacion|no funciona)\b/, 3],
    ],
  },
  {
    category: "Operaciones · Apertura y acceso a ambientes",
    patterns: [
      [/\b(?:abrir|aperturar|apertura|abran)\b.{0,45}\b(?:laboratorio|aula|bano|computo)\b/, 4],
      [/\b(?:laboratorio|aula|bano)\b.{0,35}\b(?:esta cerrado|cerrada|no esta abierto|no esta abierta|inhabilitado)\b/, 4],
      [/\bno puedo ingresar (?:al|a) (?:laboratorio|aula|bano|salon)\b/, 4],
    ],
    negatives: [/\b(?:jaguar|plataforma|sistema|correo)\b/],
  },
  {
    category: "Operaciones · Mobiliario y materiales",
    patterns: [
      [/\b(?:faltan?|necesito|solicito|reponer|cambiar)\b.{0,35}\b(?:sillas?|taburetes?|biopacks?|materiales?|escritorios?)\b/, 4],
      [/\b(?:sillas?|taburetes?|materiales?|mobiliario)\b.{0,35}\b(?:faltan?|danados?|mal estado|necesito)\b/, 3],
    ],
  },
  {
    category: "Operaciones · Programación de laboratorios",
    patterns: [
      [/\b(?:envio|remito|solicitud|pedido)\b.{0,35}\b(?:programacion|rol|laboratorio)\b/, 4],
      [/\b(?:oportunidad|plazo)\b.{0,40}\b(?:enviar solicitud de laboratorio|programacion de laboratorio)\b/, 3],
    ],
  },
  {
    category: "Operaciones · Limpieza y ambiente",
    patterns: [
      [/\b(?:personal de limpieza|servicio de limpieza|solicitud de limpieza)\b/, 4],
      [/\b(?:mucho ruido|ruido por los trabajos|generando ruido)\b/, 3],
    ],
  },
  {
    category: "Seguridad · Salud y ambiente",
    patterns: [
      [/\b(?:derrame de mercurio|mercurio|termometro de mercurio)\b/, 4],
      [/\b(?:zancudos|dengue|picadura|riesgo sanitario)\b/, 4],
    ],
  },
];

const GENERIC_SUPPORT = /\b(?:necesito|requiero|solicito|pido)\s+(?:su\s+)?(?:apoyo|ayuda)\b|\bapoyo en (?:el )?aula\b/;

export type Classification = {
  categoryLabel: string;
  confidence: Confidence;
  explanation: string;
  matchedCategories: string[];
  ambiguous: boolean;
  score: number;
  selected: boolean;
  scope: TiScope;
  mixed: boolean;
  inclusionStatus: ScopeStatus;
  inclusionReason: string;
};

export function classifyMessage(message: Msg, staffNames: ReadonlySet<string> = new Set()): Classification | null {
  const role = detectRole(message, staffNames);
  if (role !== "reporte" || message.kind !== "chat") return null;

  const text = canonicalize(message.text);
  if (!text) return null;

  // El perfil TI se evalúa ANTES de elegir candidatos. Las reglas concretas
  // compiten primero; "ayuda", "apoyo" y "urgente" sólo alimentan la regla
  // genérica cuando no hay evidencia tecnológica específica.
  const scope = analyzeTiScope(message.text);

  const scores = RULES.map((rule) => {
    const positive = rule.patterns.reduce((sum, [pattern, weight]) => sum + (pattern.test(text) ? weight : 0), 0);
    const negative = rule.negatives?.reduce((sum, pattern) => sum + (pattern.test(text) ? 2 : 0), 0) ?? 0;
    return { category: rule.category, score: Math.max(0, positive - negative) };
  }).filter((entry) => entry.score > 0).sort((a, b) => b.score - a.score);

  if (scores.length === 0) {
    if (!GENERIC_SUPPORT.test(text)) return null;
    return {
      categoryLabel: OTHER_CATEGORY,
      confidence: "baja",
      explanation: "Se solicita apoyo, pero el mensaje no describe el problema. Requiere revisión humana.",
      matchedCategories: [OTHER_CATEGORY],
      ambiguous: false,
      score: 1,
      selected: false,
      scope,
      mixed: scope.mixed,
      inclusionStatus: scope.status === "no_pertinente" ? "no_pertinente" : "requiere_revision",
      inclusionReason: scope.reason,
    };
  }

  const [best, second] = scores;
  const close = Boolean(second && best.score - second.score <= 1);
  const confidence: Confidence = close ? "baja" : best.score >= 4 ? "alta" : best.score >= 2 ? "media" : "baja";
  const matchedCategories = scores.map((entry) => entry.category);
  const explanation = close
    ? `Coincidencias múltiples: ${matchedCategories.join("; ")}. No se selecciona automáticamente.`
    : `Regla con peso ${best.score} para ${best.category}${second ? `; también coincide(${second.score}): ${second.category}` : ""}.`;

  return {
    categoryLabel: best.category,
    confidence,
    explanation,
    matchedCategories,
    ambiguous: close || scope.mixed,
    score: best.score,
    selected: confidence !== "baja" && !close && !scope.mixed && scope.status === "ti_detectada",
    scope,
    mixed: scope.mixed,
    inclusionStatus: scope.status,
    inclusionReason: scope.reason,
  };
}

export type ClassifyOptions = {
  staffNames?: ReadonlySet<string>;
  tiStaffNames?: ReadonlySet<string>;
  windowMinutes?: number;
  conversationKey?: string;
  /** Catálogo institucional de remitentes. Cuando se entrega, sólo docentes reconocidos generan candidatos. */
  senderCatalog?: SenderCatalog;
};

export function classify(messages: Msg[], options: ClassifyOptions = {}): Candidate[] {
  const staffNames = options.staffNames ?? new Set<string>();
  const tiStaffNames = options.tiStaffNames ?? staffNames;
  const windowMinutes = options.windowMinutes ?? 90;

  return messages.flatMap((message, index) => {
    // Gate de remitente ANTES de clasificar: personal TI, otras áreas y
    // desconocidos nunca generan incidencias en V3 ni en V4 cuando se aplica
    // el perfil de importación desde import-service.
    if (options.senderCatalog && identifySender(message.sender, options.senderCatalog).role !== "docente") return [];
    const result = classifyMessage(message, staffNames);
    if (!result) return [];

    const correlation = correlate(messages, index, result.categoryLabel, { staffNames, tiStaffNames, windowMinutes });
    let inclusionStatus: ScopeStatus = result.inclusionStatus;
    let excluded = false;
    let inclusionReason = result.inclusionReason;

    if (result.scope.status === "fuera_alcance") {
      if (correlation.tiAttendance) {
        inclusionStatus = "atencion_ti";
        inclusionReason = `${result.scope.reason} ${correlation.tiAttendanceReason}`;
      } else {
        excluded = true;
        inclusionReason = result.scope.reason;
      }
    }
    if (result.categoryLabel === OTHER_CATEGORY || result.scope.mixed) {
      inclusionStatus = "requiere_revision";
    }
    if (result.scope.status === "no_pertinente") excluded = true;

    return [{
      id: message.id || `${message.position}-${normalize(message.sender)}-${index}`,
      position: message.position,
      date: message.dateString,
      time: message.time,
      requesterName: message.sender,
      originalMessage: message.text,
      categoryLabel: result.categoryLabel,
      requestType: requestTypeFor(result.categoryLabel),
      contextualization: correlation.contextualization,
      confidence: result.confidence,
      explanation: result.explanation,
      matchedCategories: CATEGORY_NAMES.filter((name) => result.matchedCategories.includes(name)),
      ambiguous: result.ambiguous,
      role: detectRole(message, staffNames),
      suggestedStatus: correlation.suggestedStatus,
      responses: correlation.responses,
      associationUncertain: correlation.uncertain,
      selected: result.selected && !excluded && inclusionStatus === "ti_detectada",
      reason: result.explanation,
      scope: result.scope,
      inclusionStatus,
      inclusionReason,
      excluded,
    }];
  });
}
