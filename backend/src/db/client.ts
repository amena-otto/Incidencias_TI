import "dotenv/config";
import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { env, isProduction, requireDatabaseUrl } from "../config/env.js";
import * as schema from "./schema.js";

const connectionString = requireDatabaseUrl();
const isNeon = /neon\.tech/i.test(connectionString);

export const pool = new Pool({
  connectionString,
  max: isProduction ? 10 : 5,
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 10_000,
  ssl: isNeon ? { rejectUnauthorized: false } : undefined,
});

pool.on("error", (error) => {
  // No se registra la cadena de conexión ni consultas con datos personales.
  process.stderr.write(`[${new Date().toISOString()}] ERROR pool PostgreSQL: ${error.message}\n`);
});

export const db = drizzle(pool, { schema });
export const dbConfig = { timezone: "America/Lima", driver: "pg", orm: "drizzle", environment: env.NODE_ENV };
