import bcrypt from "bcryptjs";
import { env } from "../config/env.js";

/** bcrypt con factor de costo configurado (por defecto 12). Nunca se almacena texto plano. */
export async function hashPassword(plain: string): Promise<string> {
  if (plain.length < 12) throw new Error("La contraseña debe tener al menos 12 caracteres");
  return bcrypt.hash(plain, env.BCRYPT_ROUNDS);
}

export async function verifyPassword(plain: string, hash: string | null): Promise<boolean> {
  if (!hash) return false;
  return bcrypt.compare(plain, hash);
}
