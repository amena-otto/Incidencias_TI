import { OTHER_CATEGORY } from "../categories.js";
import { containsPhrase, isNegation, normalizeForAnalysis, phraseTokens } from "./normalize.js";
import type { Concept, ConceptMatch, DetectionResult, DictionarySnapshot } from "./types.js";

/**
 * Clasificación por palabras clave. Sin ventanas, sin modelos y sin frases
 * exclusivas de un mes: sólo términos del diccionario configurable.
 */
const REQUEST_SIGNAL = /\b(?:solicit\w*|pid\w*|requier\w*|necesit\w*|ayud\w*|apoy\w*|colaboracion|favor|pueden|podria\w*|problema\w*|inconveniente\w*|falla\w*|error|no|sin|falt\w*|hace\s+falta|da[nñ]ad\w*|roto|intermitente|lent\w*|se\s+(?:cae|cayo|corta|corto|cae)|report\w*|ruido|olor|gas|zancudos|en\s+ese\s+estado|cerrad\w*|hay)\b/i;

/** Términos de ubicación o cortesía: nunca definen una categoría por sí solos. */
const CONTEXT_ONLY = new Set([
  "aula", "salon", "sala", "laboratorio", "lab", "auditorio", "oficina", "pasillo", "piso",
  "estudiantes", "clase", "hoy", "viernes", "evento", "blanco", "hojas", "cursor", "acceso",
  "por favor", "buenas", "buenos", "gracias",
]);

function isContextOnly(term: string): boolean {
  return phraseTokens(term).every((token) => CONTEXT_ONLY.has(token));
}

function keywordEntries(concept: Concept): string[] {
  return [...new Set([
    ...concept.expressions,
    ...concept.synonyms,
    ...concept.variants,
    ...concept.abbreviations,
  ].filter((term) => term.trim() && !isContextOnly(term)))];
}

function negatedBefore(tokens: readonly string[], index: number, term: string): boolean {
  if (phraseTokens(term).some(isNegation)) return false;
  return tokens.slice(Math.max(0, index - 3), index).some(isNegation);
}

function firstIndexOf(tokens: readonly string[], term: string): number {
  const needle = phraseTokens(term);
  if (!needle.length || needle.length > tokens.length) return -1;
  for (let index = 0; index <= tokens.length - needle.length; index += 1) {
    if (needle.every((token, offset) => tokens[index + offset] === token)) return index;
  }
  return -1;
}

type Bucket = { score: number; matches: ConceptMatch[]; evidence: string[]; terms: string[] };

/**
 * Devuelve null cuando el mensaje no contiene palabras clave del diccionario o
 * no representa una solicitud/problema: esos mensajes se descartan.
 */
export function detect(text: string, dictionary: DictionarySnapshot): DetectionResult | null {
  const normalized = normalizeForAnalysis(text);
  if (!normalized.tokens.length || !REQUEST_SIGNAL.test(normalized.canonical)) return null;

  const byCategory = new Map<string, Bucket>();
  for (const concept of dictionary.concepts) {
    if (!concept.active) continue;
    const matchedTerms = keywordEntries(concept)
      .map((term) => ({ term, index: firstIndexOf(normalized.tokens, term) }))
      .filter((entry) => entry.index >= 0);
    if (!matchedTerms.length) continue;

    const bucket = byCategory.get(concept.category) ?? { score: 0, matches: [], evidence: [], terms: [] };
    const weight = concept.weight * Math.min(matchedTerms.length, 2);
    bucket.score += weight;
    for (const entry of matchedTerms) {
      const negated = negatedBefore(normalized.tokens, entry.index, entry.term);
      bucket.terms.push(entry.term);
      bucket.matches.push({
        conceptKey: concept.key,
        conceptName: concept.name,
        category: concept.category,
        matchedTerm: entry.term,
        kind: "sinonimo",
        weight,
        priority: concept.priority,
        position: entry.index,
        negated,
        evidence: `Palabra clave «${entry.term}» del concepto «${concept.name}» (peso ${weight})${negated ? "; negación de capacidad contabilizada como problema" : ""}`,
      });
    }
    bucket.evidence.push(...bucket.matches.slice(-matchedTerms.length).map((match) => match.evidence));
    for (const negative of concept.negatives) {
      if (containsPhrase(normalized.tokens, negative)) bucket.score = Math.max(0, bucket.score - 1);
    }
    byCategory.set(concept.category, bucket);
  }

  const categories = [...byCategory.entries()]
    .map(([category, bucket]) => ({ category, ...bucket }))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score || a.category.localeCompare(b.category));
  if (!categories.length) return null;

  const [best, ...rest] = categories;
  // Una segunda categoría con evidencia fuerte (aunque el ganador repita
  // términos) es contradictoria y debe ir a revisión manual.
  const significant = rest.filter((entry) => entry.score >= Math.max(2, best.score * 0.45));
  const ambiguous = significant.length > 0;
  const keywords = [...new Set(best.terms)];
  const alternatives = categories.map((entry) => ({
    category: entry.category,
    score: entry.score,
    justification: `Palabras clave: ${[...new Set(entry.terms)].slice(0, 5).join(", ")}`,
    concepts: [...new Set(entry.matches.map((match) => match.conceptKey))],
  }));

  return {
    categoryLabel: best.category,
    alternatives,
    matchedCategories: categories.map((entry) => entry.category),
    confidence: ambiguous ? "baja" : best.score >= 5 ? "alta" : "media",
    score: best.score,
    explanation: ambiguous
      ? `Categorías contradictorias por palabras clave: ${categories.map((entry) => `${entry.category} (${entry.score})`).join("; ")}. Requiere revisión manual.`
      : `Palabras clave «${keywords.slice(0, 5).join("», «")}» → ${best.category} (puntuación ${best.score}).`,
    ambiguous,
    ruleApplied: [...new Set(best.matches.map((match) => match.conceptKey))].join(" + ") || "sin concepto",
    concepts: best.matches,
    generic: best.category === OTHER_CATEGORY,
  };
}
