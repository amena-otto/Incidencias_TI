import type { Candidate, ClassifyOptions } from "../rules.js";
import type { Msg } from "../../importer/whatsapp.js";
import { dictionaryRepository } from "./repository.js";
import { classifyWithCatalog } from "./pipeline.js";
import { templateRepository } from "./templates.js";
import type { DictionarySnapshot, ScopeConfig, TemplateCatalog } from "./types.js";

export type V4ClassifyOptions = ClassifyOptions & {
  dictionary?: DictionarySnapshot;
  templates?: TemplateCatalog;
  scope?: Partial<ScopeConfig>;
};

/**
 * Adaptador con acceso a Neon: resuelve diccionario y plantillas activos y
 * delega la clasificación al pipeline puro. La evaluación sin base de datos
 * debe usar `classifyWithCatalog` directamente.
 */
export async function classifyV4(messages: Msg[], options: V4ClassifyOptions = {}): Promise<Candidate[]> {
  const [dictionary, templates] = await Promise.all([
    options.dictionary ?? dictionaryRepository.snapshot(),
    options.templates ?? templateRepository.snapshot(),
  ]);
  return classifyWithCatalog(messages, { ...options, dictionary, templates });
}
