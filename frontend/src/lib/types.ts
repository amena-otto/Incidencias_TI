export type Role = "admin" | "tecnico" | "consulta";

export type User = {
  id: string;
  fullName: string;
  email: string;
  role: Role;
};

export type AuthState = {
  authenticated: boolean;
  user?: User;
  permissions: string[];
  csrfToken?: string;
  expiresAt?: string;
};

export type Category = {
  id: string;
  name: string;
  group: "ti" | "asistencia" | "operaciones" | "infraestructura" | "seguridad" | "otros";
  description: string | null;
  keywords: string[];
  active: boolean;
};

export type TeacherSuggestion = {
  teacherId: string;
  fullName: string;
  method: string;
  score: number;
};

export type Teacher = {
  id: string;
  fullName: string;
  normalizedName: string;
  email: string | null;
  active: boolean;
  aliases: string[];
};

export type TeacherPhone = {
  id: string;
  teacherId: string;
  originalNumber: string;
  normalizedNumber: string;
  isPrimary: boolean;
  active: boolean;
  createdAt: string;
};

export type TeacherImportRow = {
  rowNumber: number;
  nombres: string;
  apellidos: string;
  fullName: string;
  email: string;
  code: string;
  alias: string;
  errors: string[];
  duplicate: boolean;
  selected: boolean;
};

export type Student = {
  id: string;
  fullName: string;
  normalizedName: string;
  email: string | null;
  code: string | null;
  active: boolean;
  createdAt: string;
  updatedAt: string;
};

/** Metadatos de trazabilidad; no forman parte del contrato del clasificador. */
export type RequesterKind = "docente" | "estudiante" | "otra_area" | "ti" | "desconocido";
export type IncidentOrigin = "importacion" | "manual" | "api";

export const REQUESTER_KIND_LABELS: Record<RequesterKind, string> = {
  docente: "Docente",
  estudiante: "Estudiante",
  otra_area: "Otra área",
  ti: "TI",
  desconocido: "Sin identificar",
};

export const INCIDENT_ORIGIN_LABELS: Record<IncidentOrigin, string> = {
  importacion: "Importación",
  manual: "Manual",
  api: "API",
};

export type InclusionStatus =
  | "ti_detectada"
  | "atencion_ti"
  | "requiere_revision"
  | "fuera_alcance"
  | "no_pertinente"
  | "pendiente_identificacion";

export const INCLUSION_LABELS: Record<InclusionStatus, string> = {
  ti_detectada: "Incidencia TI detectada",
  atencion_ti: "Atención de TI vinculada",
  requiere_revision: "Requiere revisión",
  fuera_alcance: "Fuera del alcance TI",
  no_pertinente: "Mensaje no pertinente",
  pendiente_identificacion: "Pendiente de identificación",
};

export type ContextOrigin = "SOLUCION_REAL" | "CONTEXTO_REAL" | "PLANTILLA_GENERICA" | "REVISION_MANUAL";

export type ContextTemplate = {
  key: string;
  category: string;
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

export type TemplateFeedback = {
  originalText: string;
  suggestedText: string;
  correctedText: string;
  category: string;
  contextOrigin: ContextOrigin;
  reviewerName: string;
  reviewedAt: string;
  classifierVersion: string;
};

export type PreviewCandidate = {
  candidateId: string;
  position: number;
  date: string;
  time: string;
  /** Remitente original: se conserva para trazabilidad, no se muestra como columna editable. */
  requesterName: string;
  /** Tipo de solicitante derivado del rol del clasificador; sólo trazabilidad. */
  requesterKind: RequesterKind;
  originalMessage: string;
  /** Fragmentos originales agrupados por el motor V4. */
  fragments?: Array<{ id: string; position: number; date: string; time: string; sender: string; text: string }>;
  categoryLabel: string;
  /** Alias amigable de presentación; no se envía como categoría canónica. */
  displayCategoryLabel?: string;
  contextualization: string;
  /** Origen del texto: sólo V4; se muestra en revisión de forma discreta. */
  contextOrigin?: ContextOrigin;
  contextTemplateId?: string | null;
  confidence: "alta" | "media" | "baja";
  explanation: string;
  matchedCategories: string[];
  ambiguous: boolean;
  suggestedStatus: string;
  responses: Array<{
    id: string;
    position: number;
    sender: string;
    text: string;
    date: string;
    time: string;
    role: string;
    uncertain: boolean;
    score: number;
    isStaff: boolean;
    associationSource?: "automatic" | "manual";
  }>;
  teacherId: string | null;
  teacherSuggestion: TeacherSuggestion | null;
  teacherCandidates: TeacherSuggestion[];
  teacherName: string | null;
  requestType: string;
  inclusionStatus: InclusionStatus;
  inclusionReason: string;
  tiTopics: string[];
  nonTiTopics: string[];
  mixed: boolean;
  possibleDuplicate: boolean;
  selected: boolean;
};

export type ExcludedMessage = {
  position: number;
  date: string;
  time: string;
  sender: string;
  originalMessage: string;
  status: InclusionStatus | "duplicado";
  reason: string;
};

export type UnlinkedResponse = {
  id: string;
  position: number;
  date: string;
  time: string;
  sender: string;
  text: string;
  responseType: "SOLUCION_REAL" | "CONTEXTO_REAL" | null;
  suggestedCandidates: Array<{ candidateId: string; minutesAfterReport: number }>;
  reason: string;
};

export type ImportPreview = {
  token: string;
  sourceName: string;
  channel: "whatsapp_txt" | "texto_pegado";
  totalMessages: number;
  contentHash: string;
  conversationKey?: string;
  candidates: PreviewCandidate[];
  excluded: ExcludedMessage[];
  unlinkedResponses: UnlinkedResponse[];
  excludedReasons: Array<{ status: string; reason: string; count: number }>;
  stats: {
    analyzed: number;
    detected: number;
    high: number;
    medium: number;
    low: number;
    ambiguous: number;
    responses: number;
    discarded: number;
    possibleDuplicates: number;
    includedTi: number;
    tiWithAttention: number;
    requiresReview: number;
    excludedOutOfScope: number;
    excludedNotRelevant: number;
    excludedDuplicates: number;
    excludedPendingIdentification?: number;
    tiResponsesDetected: number;
    tiResponsesLinkedAutomatically: number;
    tiResponsesLinkedManually: number;
    tiResponsesPending: number;
    tiResponsesUnrelated: number;
  };
  format: string;
  invalidDates: number;
};

export type CommitResult = {
  analyzed: number;
  detected: number;
  confirmed: number;
  saved: number;
  duplicateMessages: number;
  rejected: number;
  responsesSaved: number;
  importId: string | null;
  duplicateConversation: boolean;
  responsesLinkedAutomatically?: number;
  responsesLinkedManually?: number;
  responsesMarkedUnrelated?: number;
  responsesPending?: number;
};

export type IncidentListItem = {
  id: string;
  incidentDate: string;
  incidentTime: string;
  requesterName: string;
  originalMessage: string;
  categoryLabel: string;
  categoryId: string | null;
  requestType: string;
  status: string;
  contextualization: string | null;
  contextOrigin: ContextOrigin | null;
  requesterKind: RequesterKind | null;
  origin: IncidentOrigin;
  confidenceLevel: string | null;
  possibleDuplicate: string | null;
  teacherId: string | null;
  teacherName: string | null;
  assignedName: string | null;
  channel: string;
  importId: string | null;
  createdAt: string;
  /** Hitos de atención; se muestran sólo como trazabilidad operativa. */
  firstResponseAt: string | null;
  attentionStartedAt: string | null;
  resolvedAt: string | null;
  closedAt: string | null;
};

export type IncidentDetail = IncidentListItem & {
  solution: string | null;
  suggestedStatus: string | null;
  teacherId: string | null;
  assignedTo: string | null;
  messages: Array<{ id: string; senderName: string; messageText: string; messageTime: string; type: string; isStaff: boolean }>;
  responses: Array<{ id: string; responderName: string; responseText: string; responseTime: string; associationConfidence: string; isUncertain: boolean }>;
  history: Array<{ id: string; action: string; previousValue: unknown; newValue: unknown; notes: string | null; createdAt: string; actor: string | null }>;
  students: Array<{ id: string; fullName: string; code: string | null; email: string | null; isRequester: boolean; linkedAt: string }>;
};

export type FilterOptions = {
  categories: Array<{ id: string; name: string }>;
  teachers: Array<{ id: string; fullName: string }>;
  responsibles: Array<{ id: string; fullName: string }>;
  students: Array<{ id: string; fullName: string }>;
  statuses: string[];
  requestTypes: string[];
  requesterKinds: RequesterKind[];
  origins: IncidentOrigin[];
};

export type Status = "pendiente" | "en_atencion" | "resuelto" | "cerrado" | "descartado";

export const STATUS_LABELS: Record<string, string> = {
  pendiente: "Pendiente",
  en_atencion: "En atención",
  resuelto: "Resuelto",
  cerrado: "Cerrado",
  descartado: "Descartado",
};

export const REQUEST_TYPE_LABELS: Record<string, string> = {
  ti: "TI",
  asistencia: "Asistencia",
  operaciones: "Operaciones",
  infraestructura: "Infraestructura",
  seguridad: "Seguridad",
  otros: "Otros",
};

/** Debe coincidir con la matriz de transiciones del backend. */
export const ALLOWED_TRANSITIONS: Record<Status, Status[]> = {
  pendiente: ["en_atencion", "resuelto", "descartado"],
  en_atencion: ["pendiente", "resuelto", "cerrado", "descartado"],
  resuelto: ["en_atencion", "cerrado"],
  cerrado: [],
  descartado: ["pendiente"],
};

export type DashboardData = {
  period: { from: string | null; to: string | null };
  indicators: {
    total: number;
    pendientes: number;
    enAtencion: number;
    resueltos: number;
    cerrados: number;
    descartados: number;
    resolutionRate: number;
    teachersIdentified: number;
    totalImports: number;
  };
  charts: {
    byCategory: Array<{ label: string; value: number }>;
    byStatus: Array<{ label: string; value: number }>;
    byRequestType: Array<{ label: string; value: number }>;
    daily: Array<{ label: string; value: number }>;
    weekly: Array<{ label: string; value: number }>;
    monthly: Array<{ label: string; value: number }>;
    topCategories: Array<{ label: string; value: number }>;
    comparison: { current: number; previous: number; delta: number };
  };
  formulas: Record<string, string>;
};

export type AppConfig = {
  timezone: string;
  contextWindowMinutes: number;
  maxUploadMb: number;
  environment: string;
  version: string;
  capabilities: Record<string, boolean>;
  classifierEngine?: ClassifierEngine;
  classifierVersion?: string;
  dictionaryVersion?: string;
  dictionarySource?: "neon" | "memoria";
  tiScope?: ClassifierScope;
};

/** V4: tipos del clasificador explicable. El backend es la única fuente de reglas. */
export type ClassifierEngine = "v3" | "v4";

export type ClassifierScope = {
  profile: string;
  allowedCategories: string[];
  conditionalCategories: string[];
  excludeNonTiByDefault: boolean;
  requireTiEvidenceForNonTi: boolean;
};

export type ClassifierConcept = {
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

export type ClassifierOverview = {
  classifierVersion: string;
  dictionaryVersion: string;
  templatesVersion: string;
  storage: "neon" | "memoria";
  migrationPending: boolean;
  engine: ClassifierEngine;
  scope: ClassifierScope;
  concepts: number;
  activeConcepts: number;
  categories: number;
  ruleVersions: number;
  statisticalModel: { enabled: boolean; reason: string };
};

export type ClassifierFeedback = {
  originalText: string;
  suggestedCategory: string;
  correctedCategory: string;
  reason: string;
  concepts: string[];
  ruleApplied: string;
  reviewerName: string;
  reviewedAt: string;
  classifierVersion: string;
  dictionaryVersion: string;
  suggestedTemplate?: string | null;
  correctedTemplate?: string | null;
  contextOrigin?: ContextOrigin | null;
};

export type ClassifierSuggestion = {
  id: string;
  kind: string;
  conceptKey: string | null;
  title: string;
  payload: unknown;
  evidenceCount: number;
  status: "pendiente" | "aprobada" | "rechazada";
  notes: string | null;
  createdAt: string;
  resolvedAt: string | null;
};

export type ClassifierRuleVersion = {
  id: string;
  version: string;
  snapshot: { version: string; concepts: ClassifierConcept[]; source: string };
  notes: string | null;
  active: boolean;
  createdAt: string;
};

export type HealthData = {
  status: string;
  database: { connected: boolean; latencyMs: number };
  uptimeSeconds: number;
  environment: string;
  timezone: string;
};

export type SystemUser = {
  id: string;
  fullName: string;
  email: string;
  role: Role;
  active: boolean;
  createdAt: string;
  hasPassword: boolean;
};
