import type { Msg } from "../../importer/whatsapp.js";
import type { Confidence } from "../../db/schema.types.js";

/** Versión del motor simplificado: palabras clave + plantillas, sin IA. */
export const CLASSIFIER_VERSION = "V4.1.0";
export const DICTIONARY_VERSION = "V4.1.0-seed";
export const TEMPLATE_CATALOG_VERSION = "V4.1.0-plantillas";
export const SCOPE_PROFILE = "TI_INSTITUCIONAL";
/** El contexto real sólo se busca en los 10 minutos posteriores al reporte. */
export const CONTEXT_WINDOW_MINUTES = 10;

export type Concept = {
  id: string;
  key: string;
  category: string;
  name: string;
  description: string;
  synonyms: string[];
  expressions: string[];
  variants: string[];
  abbreviations: string[];
  related: string[];
  negatives: string[];
  weight: number;
  priority: number;
  active: boolean;
  updatedAt: string;
  version: string;
};

export type DictionarySnapshot = {
  version: string;
  concepts: Concept[];
  source: "neon" | "memoria";
};

/** Origen del texto guardado como contextualización. Nunca se infiere resolución de una plantilla. */
export type ContextOrigin = "SOLUCION_REAL" | "CONTEXTO_REAL" | "PLANTILLA_GENERICA" | "REVISION_MANUAL";

export type ContextTemplate = {
  key: string;
  category: string;
  /** Dirección de marcación; vacío para el resto de categorías. */
  direction: "entrada" | "salida" | null;
  text: string;
  active: boolean;
  updatedAt: string;
  version: string;
};

export type TemplateCatalog = {
  version: string;
  templates: ContextTemplate[];
  source: "neon" | "memoria";
};

export type NormalizedMessage = {
  original: string;
  canonical: string;
  tokens: string[];
  negations: string[];
  emojis: string[];
  location: string | null;
  device: string | null;
};

export type MatchKind = "expresion" | "sinonimo" | "variante" | "abreviatura" | "relacionado" | "ventana";

export type ConceptMatch = {
  conceptKey: string;
  conceptName: string;
  category: string;
  matchedTerm: string;
  kind: MatchKind;
  weight: number;
  priority: number;
  position: number;
  negated: boolean;
  evidence: string;
  window?: string[];
};

export type CategoryAlternative = {
  category: string;
  score: number;
  justification: string;
  concepts: string[];
};

export type DetectionResult = {
  categoryLabel: string;
  alternatives: CategoryAlternative[];
  matchedCategories: string[];
  confidence: Confidence;
  score: number;
  explanation: string;
  ambiguous: boolean;
  ruleApplied: string;
  concepts: ConceptMatch[];
  generic: boolean;
};

export type ScopeStatus =
  | "ti_detectada"
  | "atencion_ti"
  | "requiere_revision"
  | "fuera_alcance"
  | "no_pertinente"
  | "pendiente_identificacion";

export type ScopeConfig = {
  profile: string;
  allowedCategories: string[];
  conditionalCategories: string[];
  excludeNonTiByDefault: boolean;
  requireTiEvidenceForNonTi: boolean;
};

export type ScopeDecision = {
  status: ScopeStatus;
  reason: string;
  profile: string;
  allowedCategories: string[];
  tiTopics: string[];
  nonTiTopics: string[];
  mixed: boolean;
};

export type ConversationStage =
  | "reporte"
  | "respuesta_ti"
  | "solicitud_ubicacion"
  | "desplazamiento"
  | "accion_tecnica"
  | "seguimiento"
  | "confirmacion_solucion"
  | "no_relacionado";

/** Cada vínculo conserva la evidencia que lo justifica; nunca se infiere sólo por cercanía. */
export type MessageLink = {
  messageId: string;
  position: number;
  sender: string;
  text: string;
  date: string;
  time: string;
  stage: ConversationStage;
  score: number;
  uncertain: boolean;
  isStaff: boolean;
  isTiStaff: boolean;
  evidence: string[];
  topicEvidence: boolean;
  locationEvidence: boolean;
  authorEvidence: boolean;
};

export type ConversationAnalysis = {
  reportId: string;
  reportPosition: number;
  links: MessageLink[];
  requestLocation: MessageLink | null;
  displacement: MessageLink | null;
  technicalAction: MessageLink | null;
  contextualResponse: MessageLink | null;
  followUp: MessageLink | null;
  attendance: MessageLink | null;
  solution: MessageLink | null;
  previousContext: MessageLink[];
  suggestedStatus: "pendiente" | "en_atencion" | "resuelto";
  uncertain: boolean;
  tiAttendance: boolean;
  tiAttendanceReason: string;
  explanation: string;
};

export type Contextualization = {
  text: string;
  origin: ContextOrigin;
  templateKey: string | null;
  /** Sólo una solución real detectada en WhatsApp permite afirmar resolución. */
  resolved: boolean;
  facts: string[];
  inferences: string[];
  evidence: Array<{ messageId: string; position: number; date: string; time: string }>;
  verifiedDates: boolean;
  explanation: string;
};

/** Interfaz preparada para un modelo estadístico local futuro. No está activa. */
export type StatisticalPrediction = {
  category: string;
  score: number;
  modelVersion: string;
};

export interface OptionalStatisticalClassifier {
  readonly enabled: boolean;
  readonly modelVersion: string;
  predict(input: { text: string; original: string }): Promise<StatisticalPrediction | null>;
}

export interface DictionaryReader {
  snapshot(): Promise<DictionarySnapshot>;
}

export interface FeedbackRepository {
  record(entry: FeedbackEntry & { candidateId?: string; importId?: string | null }): Promise<void>;
  list(limit?: number): Promise<FeedbackEntry[]>;
}

export type FeedbackEntry = {
  originalText: string;
  originalHash: string;
  suggestedCategory: string;
  correctedCategory: string;
  reason: string;
  concepts: string[];
  ruleApplied: string;
  reviewerId: string | null;
  reviewerName: string;
  reviewedAt: string;
  classifierVersion: string;
  dictionaryVersion: string;
  suggestedTemplate?: string | null;
  correctedTemplate?: string | null;
  contextOrigin?: ContextOrigin | null;
};

export type ClassificationOptions = {
  staffNames?: ReadonlySet<string>;
  tiStaffNames?: ReadonlySet<string>;
  windowMinutes?: number;
  messages?: readonly Msg[];
  messageIndex?: number;
  /** Los mensajes fragmentados se escanean después del último fragmento. */
  scanFromIndex?: number;
  /** La ventana de 10 minutos se mide desde el primer fragmento. */
  windowStart?: Date;
  scope?: ScopeConfig;
  dictionary?: DictionarySnapshot;
  templates?: TemplateCatalog;
};

export type V4Decision = {
  detection: DetectionResult;
  scope: ScopeDecision;
  conversation: ConversationAnalysis;
  contextualization: Contextualization;
  version: string;
  dictionaryVersion: string;
  templatesVersion: string;
};
