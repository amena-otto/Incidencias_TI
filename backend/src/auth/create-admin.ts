import "dotenv/config";
import { eq } from "drizzle-orm";
import { db, pool } from "../db/client.js";
import { profiles } from "../db/schema.js";
import { hashPassword } from "./password.js";

/**
 * Procedimiento seguro para crear el primer administrador.
 * No existen credenciales predeterminadas: todos los datos vienen de variables
 * de entorno inyectadas por el operador en el servidor, nunca del repositorio.
 *
 * Uso: ADMIN_EMAIL=... ADMIN_PASSWORD=... ADMIN_FULL_NAME=... npm run create:admin
 */
const email = process.env.ADMIN_EMAIL?.trim().toLocaleLowerCase("es");
const password = process.env.ADMIN_PASSWORD;
const fullName = process.env.ADMIN_FULL_NAME?.trim();
const reset = process.env.ADMIN_RESET_PASSWORD === "1";

if (!email || !password || !fullName) {
  console.error("Se requieren ADMIN_EMAIL, ADMIN_PASSWORD y ADMIN_FULL_NAME.");
  process.exitCode = 1;
} else {
  try {
    const [existing] = await db.select({ id: profiles.id }).from(profiles).where(eq(profiles.email, email)).limit(1);
    const passwordHash = await hashPassword(password);
    if (existing && !reset) {
      console.error("El correo ya existe. Usa ADMIN_RESET_PASSWORD=1 para actualizar su contraseña de forma auditada.");
      process.exitCode = 1;
    } else if (existing) {
      await db.update(profiles).set({ passwordHash, updatedAt: new Date() }).where(eq(profiles.id, existing.id));
      console.log("Contraseña del administrador actualizada.");
    } else {
      await db.insert(profiles).values({ email, fullName, passwordHash, role: "admin", active: true });
      console.log("Primer administrador creado. No se imprime la contraseña.");
    }
  } catch (error) {
    console.error("No se pudo crear el administrador:", error instanceof Error ? error.message : "error desconocido");
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}
