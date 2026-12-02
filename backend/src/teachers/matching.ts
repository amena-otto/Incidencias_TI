import { normalize, sharedTokens, similarity, wordSimilarity } from "../lib/text.js";

export type TeacherRecord = { id: string; fullName: string; normalizedName: string };
export type AliasRecord = { teacherId: string; alias: string; normalizedAlias: string };
export type MatchMethod = "telefono" | "exacto" | "alias" | "normalizado" | "palabras" | "aproximado";

export type TeacherSuggestion = {
  teacherId: string;
  fullName: string;
  method: MatchMethod;
  score: number;
};

export type TeacherMatch = {
  suggestion: TeacherSuggestion | null;
  suggestions: TeacherSuggestion[];
  ambiguous: boolean;
  autoLink: boolean;
  explanation: string;
};

/**
 * Coincidencia jerárquica: exacto → alias → normalizado → palabras → aproximado.
 * Las coincidencias aproximadas y las ambiguas son sugerencias: nunca se enlazan
 * automáticamente. Se conserva siempre el nombre original de WhatsApp.
 */
export function matchTeacher(
  rawName: string,
  teachers: readonly TeacherRecord[],
  aliases: readonly AliasRecord[],
): TeacherMatch {
  const input = normalize(rawName);
  if (!input) return { suggestion: null, suggestions: [], ambiguous: false, autoLink: false, explanation: "Sin nombre para comparar" };

  const candidates: TeacherSuggestion[] = [];
  const push = (teacher: TeacherRecord, method: MatchMethod, score: number) => {
    if (!candidates.some((item) => item.teacherId === teacher.id && item.method === method)) {
      candidates.push({ teacherId: teacher.id, fullName: teacher.fullName, method, score });
    }
  };

  for (const teacher of teachers) {
    if (input === normalize(teacher.fullName)) push(teacher, "exacto", 100);
    else if (input === teacher.normalizedName) push(teacher, "normalizado", 95);

    const tokenScore = wordSimilarity(input, teacher.fullName);
    const shared = sharedTokens(input, teacher.fullName);
    if (tokenScore >= 0.75 || shared.length >= 2) push(teacher, "palabras", 60 + tokenScore * 20);

    const approximate = similarity(input, teacher.fullName);
    if (approximate >= 0.82) push(teacher, "aproximado", approximate * 50);
  }

  for (const alias of aliases) {
    if (input === normalize(alias.alias) || input === alias.normalizedAlias) {
      const teacher = teachers.find((item) => item.id === alias.teacherId);
      if (teacher) push(teacher, "alias", 98);
    }
  }

  const priority: Record<MatchMethod, number> = { telefono: 5, exacto: 4, alias: 3, normalizado: 3, palabras: 2, aproximado: 1 };
  candidates.sort((a, b) => priority[b.method] - priority[a.method] || b.score - a.score);
  const best = candidates[0] ?? null;
  const ambiguous = Boolean(best && candidates.some((item) => item.teacherId !== best.teacherId && priority[item.method] === priority[best.method]));
  // Sólo coincidencias exactas, alias o normalizadas pueden enlazarse solas.
  // "palabras" y "aproximado" quedan como sugerencias para revisión humana.
  const autoLink = Boolean(best && !ambiguous && ["exacto", "alias", "normalizado"].includes(best.method));

  return {
    suggestion: best,
    suggestions: candidates.slice(0, 3),
    ambiguous,
    autoLink,
    explanation: best
      ? `Coincidencia ${best.method}${ambiguous ? ", pero existen coincidencias competidoras" : ""}.`
      : "Sin coincidencia en el catálogo; conservar el nombre original.",
  };
}
