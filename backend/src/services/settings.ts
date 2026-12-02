import { eq } from "drizzle-orm";
import { db } from "../db/client.js";
import { settings } from "../db/schema.js";
import { env } from "../config/env.js";
import { normalizeScopeConfig } from "../classifier/v4/scope.js";
import { DEFAULT_OTHER_AREA_ALIASES, DEFAULT_TI_ALIASES } from "../classifier/v4/senders.js";
import type { ScopeConfig } from "../classifier/v4/types.js";

/** Ventana de correlación configurable desde la base de datos. */
export async function getContextWindowMinutes(): Promise<number> {
  const [row] = await db.select().from(settings).where(eq(settings.key, "context_window_minutes")).limit(1);
  const value = Number(row?.value ?? env.CONTEXT_WINDOW_MINUTES);
  return Number.isFinite(value) && value >= 5 && value <= 10080 ? value : env.CONTEXT_WINDOW_MINUTES;
}

export type ClassifierEngine = "v3" | "v4";

async function readSetting(key: string): Promise<string | null> {
  const [row] = await db.select({ value: settings.value }).from(settings).where(eq(settings.key, key)).limit(1);
  return row?.value ?? null;
}

async function writeSetting(key: string, value: string): Promise<void> {
  await db.insert(settings).values({ key, value })
    .onConflictDoUpdate({ target: settings.key, set: { value, updatedAt: new Date() } });
}

/** Feature flag: permite volver a V3 sin desplegar ni reclasificar el histórico. */
export async function getClassifierEngine(): Promise<ClassifierEngine> {
  const value = await readSetting("classifier_engine");
  return value === "v3" ? "v3" : "v4";
}

export async function setClassifierEngine(engine: ClassifierEngine): Promise<void> {
  await writeSetting("classifier_engine", engine);
}

export async function getTiScopeConfig(): Promise<ScopeConfig> {
  const value = await readSetting("ti_scope_profile");
  if (!value) return normalizeScopeConfig(null);
  try {
    return normalizeScopeConfig(JSON.parse(value) as Partial<ScopeConfig>);
  } catch {
    return normalizeScopeConfig(null);
  }
}

export async function setTiScopeConfig(config: ScopeConfig): Promise<void> {
  await writeSetting("ti_scope_profile", JSON.stringify(config));
}

export type SenderCatalogConfig = {
  tiAliases: string[];
  otherAreaAliases: string[];
};

function aliasList(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.filter((item): item is string => typeof item === "string")
      .map((item) => item.trim()).filter(Boolean);
  }
  if (typeof value !== "string") return [];
  return value.split(/[,\n;]/).map((item) => item.trim()).filter(Boolean);
}

function unique(values: string[]): string[] {
  return [...new Set(values)];
}

/**
 * Alias de remitentes configurables sin migraciones: se leen del setting
 * `sender_catalog` (JSON) y se complementan con variables de entorno. Los
 * alias verificados por defecto siempre quedan incluidos.
 */
export async function getSenderCatalogConfig(): Promise<SenderCatalogConfig> {
  const value = await readSetting("sender_catalog");
  let stored: { tiAliases?: unknown; otherAreaAliases?: unknown } = {};
  if (value) {
    try {
      stored = JSON.parse(value) as typeof stored;
    } catch {
      stored = {};
    }
  }
  return {
    tiAliases: unique([
      ...DEFAULT_TI_ALIASES,
      ...aliasList(stored.tiAliases),
      ...aliasList(env.TI_STAFF_ALIASES),
    ]),
    otherAreaAliases: unique([
      ...DEFAULT_OTHER_AREA_ALIASES,
      ...aliasList(stored.otherAreaAliases),
      ...aliasList(env.OTHER_AREA_ALIASES),
    ]),
  };
}
