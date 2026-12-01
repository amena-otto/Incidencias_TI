import { eq } from "drizzle-orm";
import { db } from "../../db/client.js";
import { settings } from "../../db/schema.js";
import { logger } from "../../lib/logger.js";
import { TEMPLATE_CATALOG_VERSION, type ContextOrigin, type ContextTemplate, type TemplateCatalog } from "./types.js";
import { SEED_TEMPLATES } from "./template-seed.js";

export {
  OTHER_CATEGORY_TEMPLATE, SEED_TEMPLATES, marcacionDirection, selectTemplate, seedTemplates,
} from "./template-seed.js";

const CATALOG_KEY = "context_templates";
const FEEDBACK_KEY = "classifier_template_feedback";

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

let memory: TemplateCatalog = {
  version: TEMPLATE_CATALOG_VERSION,
  templates: SEED_TEMPLATES.map((template) => ({ ...template })),
  source: "memoria",
};
let memoryFeedback: TemplateFeedback[] = [];

function unavailable(error: unknown): boolean {
  const value = error as { code?: unknown; message?: unknown };
  return value?.code === "42P01" || value?.code === "42703" || /does not exist|no existe/i.test(String(value?.message ?? ""));
}

function warn(error: unknown, action: string): void {
  if (unavailable(error)) logger.warn(`Plantillas: almacenamiento en memoria (${action})`);
  else logger.error(`Plantillas: error de Neon (${action})`, { code: (error as { code?: unknown })?.code });
}

function isTemplate(value: unknown): value is ContextTemplate {
  if (!value || typeof value !== "object") return false;
  const item = value as Partial<ContextTemplate>;
  return typeof item.key === "string" && typeof item.category === "string"
    && typeof item.text === "string" && typeof item.active === "boolean";
}

function parseCatalog(raw: string | null | undefined): TemplateCatalog | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<TemplateCatalog>;
    if (!Array.isArray(parsed.templates) || !parsed.templates.every(isTemplate)) return null;
    return {
      version: typeof parsed.version === "string" ? parsed.version : TEMPLATE_CATALOG_VERSION,
      templates: parsed.templates.map((template) => ({ ...template, direction: template.direction ?? null })),
      source: "neon",
    };
  } catch {
    return null;
  }
}

async function readSetting(key: string): Promise<string | null> {
  try {
    const [row] = await db.select({ value: settings.value }).from(settings).where(eq(settings.key, key)).limit(1);
    return row?.value ?? null;
  } catch (error) {
    warn(error, "lectura");
    return null;
  }
}

async function writeSetting(key: string, value: string): Promise<boolean> {
  try {
    await db.insert(settings).values({ key, value })
      .onConflictDoUpdate({ target: settings.key, set: { value, updatedAt: new Date() } });
    return true;
  } catch (error) {
    warn(error, "escritura");
    return false;
  }
}

/** Persiste el catálogo en app_settings; sin migraciones nuevas. */
/** Une el catálogo guardado con la semilla: conserva ediciones y agrega claves nuevas. */
function mergeCatalog(stored: TemplateCatalog): TemplateCatalog {
  const byKey = new Map(stored.templates.map((template) => [template.key, template]));
  const merged: ContextTemplate[] = SEED_TEMPLATES.map((seed) => {
    const saved = byKey.get(seed.key);
    return saved ? { ...seed, ...saved, direction: saved.direction ?? seed.direction } : { ...seed };
  });
  for (const saved of stored.templates) {
    if (!merged.some((template) => template.key === saved.key)) merged.push({ ...saved });
  }
  return { ...stored, templates: merged };
}

export const templateRepository = {
  async snapshot(): Promise<TemplateCatalog> {
    const stored = parseCatalog(await readSetting(CATALOG_KEY));
    if (stored) memory = mergeCatalog(stored);
    return { ...memory, templates: memory.templates.map((template) => ({ ...template })) };
  },

  async save(key: string, patch: { text?: string; active?: boolean }, actorId: string | null): Promise<ContextTemplate> {
    const current = memory.templates.find((template) => template.key === key);
    if (!current) throw new Error("No existe la plantilla solicitada");
    const next: ContextTemplate = {
      ...current,
      text: patch.text === undefined ? current.text : patch.text.trim(),
      active: patch.active === undefined ? current.active : patch.active,
      updatedAt: new Date().toISOString(),
      version: `${TEMPLATE_CATALOG_VERSION}-${Date.now()}`,
    };
    const templates = memory.templates.map((template) => template.key === key ? next : template);
    const version = next.version;
    memory = { version, templates, source: "memoria" };
    const persisted = await writeSetting(CATALOG_KEY, JSON.stringify(memory));
    if (persisted) memory = { ...memory, source: "neon" };
    logger.info("Plantilla de contexto actualizada", { key, actorId });
    return next;
  },
};

export const templateFeedbackRepository = {
  async record(entry: TemplateFeedback): Promise<void> {
    memoryFeedback = [{ ...entry }, ...memoryFeedback].slice(0, 1000);
    await writeSetting(FEEDBACK_KEY, JSON.stringify(memoryFeedback.slice(0, 200)));
  },

  async list(limit = 200): Promise<TemplateFeedback[]> {
    const raw = await readSetting(FEEDBACK_KEY);
    if (raw) {
      try {
        const parsed = JSON.parse(raw) as TemplateFeedback[];
        if (Array.isArray(parsed) && parsed.length) return parsed.slice(0, limit);
      } catch {
        // Se conserva la copia en memoria.
      }
    }
    return memoryFeedback.slice(0, limit);
  },
};
