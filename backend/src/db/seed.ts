import { db, pool } from "./client.js";
import { categories, settings } from "./schema.js";
import { CATEGORY_SEEDS } from "../classifier/categories.js";
import { env } from "../config/env.js";

/** Seed idempotente: categorías canónicas y configuración inicial. No crea usuarios ni contraseñas. */
try {
  for (const category of CATEGORY_SEEDS) {
    await db.insert(categories).values(category).onConflictDoUpdate({
      target: categories.name,
      set: {
        group: category.group,
        description: category.description,
        keywords: category.keywords,
        active: true,
      },
    });
  }

  await db.insert(settings).values([
    { key: "context_window_minutes", value: String(env.CONTEXT_WINDOW_MINUTES) },
    { key: "timezone", value: "America/Lima" },
    { key: "schema_version", value: "final-release" },
  ]).onConflictDoNothing();

  console.log(`Seed completado: ${CATEGORY_SEEDS.length} categorías y configuración inicial.`);
} finally {
  await pool.end();
}
