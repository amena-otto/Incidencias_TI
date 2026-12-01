import { SCOPE_PROFILE, type DetectionResult, type ScopeConfig, type ScopeDecision } from "./types.js";

export const DEFAULT_TI_SCOPE: ScopeConfig = {
  profile: SCOPE_PROFILE,
  allowedCategories: [
    "TI · Redes e Internet",
    "TI · Equipos audiovisuales",
    "TI · Hardware y periféricos",
    "TI · Software y plataformas",
    "TI · Impresoras",
  ],
  conditionalCategories: ["Asistencia · Marcación y asistencia"],
  excludeNonTiByDefault: true,
  requireTiEvidenceForNonTi: true,
};

const MARKING = "Asistencia · Marcación y asistencia";

export function normalizeScopeConfig(input: Partial<ScopeConfig> | null | undefined): ScopeConfig {
  const allowed = Array.isArray(input?.allowedCategories)
    ? input!.allowedCategories.filter((value): value is string => typeof value === "string" && value.trim().length > 0)
    : DEFAULT_TI_SCOPE.allowedCategories;
  const conditional = Array.isArray(input?.conditionalCategories)
    ? input!.conditionalCategories.filter((value): value is string => typeof value === "string" && value.trim().length > 0)
    : DEFAULT_TI_SCOPE.conditionalCategories;
  return {
    profile: typeof input?.profile === "string" && input.profile.trim() ? input.profile : DEFAULT_TI_SCOPE.profile,
    allowedCategories: [...new Set(allowed)],
    conditionalCategories: [...new Set(conditional)],
    excludeNonTiByDefault: input?.excludeNonTiByDefault ?? DEFAULT_TI_SCOPE.excludeNonTiByDefault,
    requireTiEvidenceForNonTi: input?.requireTiEvidenceForNonTi ?? DEFAULT_TI_SCOPE.requireTiEvidenceForNonTi,
  };
}

/**
 * Perfil TI_INSTITUCIONAL: decide qué entra al flujo TI sin borrar categorías.
 * La marcación se admite cuando hay atención TI verificable; si no, revisión.
 */
export function analyzeScope(
  detection: DetectionResult,
  options: { config?: ScopeConfig; tiAttendance?: boolean; tiAttendanceReason?: string } = {},
): ScopeDecision {
  const config = normalizeScopeConfig(options.config);
  const topScore = detection.alternatives[0]?.score ?? detection.score;
  const significant = detection.alternatives
    .filter((entry) => entry.score >= Math.max(2, topScore * 0.8))
    .map((entry) => entry.category);
  const categories = significant.length ? significant : [detection.categoryLabel];
  const tiTopics = categories.filter((category) => config.allowedCategories.includes(category));
  const conditional = categories.filter((category) => config.conditionalCategories.includes(category));
  const nonTiTopics = categories.filter((category) => !tiTopics.includes(category) && !conditional.includes(category));
  const mixed = tiTopics.length > 0 && nonTiTopics.length > 0;
  const tiAttendance = Boolean(options.tiAttendance);

  let status: ScopeDecision["status"] = "requiere_revision";
  let reason = `Perfil ${config.profile}: se conserva la categoría para revisión humana.`;

  // Una solicitud general de apoyo ("solicito apoyo", "apoyo en aula 105 C")
  // es una candidata válida como «Solicitud de apoyo TI»; el revisor decide.
  if (detection.generic) {
    return {
      status: "ti_detectada",
      reason: `Perfil ${config.profile}: solicitud de apoyo TI sin detalle técnico; se conserva como «Solicitud de apoyo TI» para revisión y selección manual.`,
      profile: config.profile,
      allowedCategories: config.allowedCategories,
      tiTopics: [detection.categoryLabel],
      nonTiTopics: [],
      mixed: false,
    };
  }

  if (detection.ambiguous) {
    return {
      status: "requiere_revision",
      reason: `Perfil ${config.profile}: categorías contradictorias por palabras clave; revisión manual antes de guardar.`,
      profile: config.profile,
      allowedCategories: config.allowedCategories,
      tiTopics,
      nonTiTopics,
      mixed: true,
    };
  }

  if (tiTopics.length && !nonTiTopics.length) {
    status = mixed ? "requiere_revision" : "ti_detectada";
    reason = `Perfil ${config.profile}: categoría TI permitida (${tiTopics.join(", ")}).`;
  } else if (conditional.includes(detection.categoryLabel) && !nonTiTopics.length) {
    status = tiAttendance ? "atencion_ti" : "ti_detectada";
    reason = tiAttendance
      ? `Perfil ${config.profile}: ${MARKING} con atención TI verificable. ${options.tiAttendanceReason ?? ""}`.trim()
      : `Perfil ${config.profile}: ${MARKING} reconocida por palabras clave; el texto de contexto se toma del catálogo de plantillas.`;
  } else if (conditional.length && !tiTopics.length) {
    status = "requiere_revision";
    reason = `Perfil ${config.profile}: ${MARKING} requiere revisión antes de registrarla como incidencia TI.`;
  } else if (config.excludeNonTiByDefault) {
    if (config.requireTiEvidenceForNonTi && tiAttendance) {
      status = "atencion_ti";
      reason = `Perfil ${config.profile}: asunto ajeno a TI con atención TI verificable. ${options.tiAttendanceReason ?? ""}`.trim();
    } else {
      status = "fuera_alcance";
      reason = `Perfil ${config.profile}: ${detection.categoryLabel} queda fuera del alcance TI. La categoría se conserva en el catálogo y en la revisión.`;
    }
  }

  return { status, reason, profile: config.profile, allowedCategories: config.allowedCategories, tiTopics, nonTiTopics, mixed };
}
