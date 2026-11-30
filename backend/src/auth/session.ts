import { randomBytes } from "node:crypto";
import type { Request, Response } from "express";
import { and, eq, gt } from "drizzle-orm";
import { db } from "../db/client.js";
import { profiles, sessions } from "../db/schema.js";
import { env, isProduction } from "../config/env.js";
import { sha256 } from "../lib/validation.js";
import type { AuthUser } from "../types/express.js";

const COOKIE_NAME = "smartdesk_session";
const TTL_MS = env.SESSION_TTL_HOURS * 60 * 60 * 1000;

function cookieValue(req: Request, name: string): string | undefined {
  const header = req.headers.cookie;
  if (!header) return undefined;
  for (const part of header.split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) return decodeURIComponent(rest.join("="));
  }
  return undefined;
}

export async function createSession(profileId: string, res: Response): Promise<{ csrfToken: string; expiresAt: Date }> {
  const token = randomBytes(32).toString("base64url");
  const csrfToken = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + TTL_MS);
  await db.insert(sessions).values({ tokenHash: sha256(token), profileId, csrfToken, expiresAt });

  res.cookie(COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "strict",
    secure: isProduction,
    path: "/api",
    maxAge: TTL_MS,
  });
  return { csrfToken, expiresAt };
}

export type SessionContext = { user: AuthUser; tokenHash: string; csrfToken: string };

export async function getSession(req: Request): Promise<SessionContext | null> {
  const token = cookieValue(req, COOKIE_NAME);
  if (!token) return null;
  const tokenHash = sha256(token);
  const [row] = await db.select({
    csrfToken: sessions.csrfToken,
    profileId: profiles.id,
    fullName: profiles.fullName,
    email: profiles.email,
    role: profiles.role,
    active: profiles.active,
  }).from(sessions)
    .innerJoin(profiles, eq(sessions.profileId, profiles.id))
    .where(and(eq(sessions.tokenHash, tokenHash), gt(sessions.expiresAt, new Date())))
    .limit(1);
  if (!row || !row.active) return null;
  return {
    tokenHash,
    csrfToken: row.csrfToken,
    user: { id: row.profileId, fullName: row.fullName, email: row.email, role: row.role },
  };
}

export async function destroySession(req: Request, res: Response): Promise<void> {
  const token = cookieValue(req, COOKIE_NAME);
  if (token) await db.delete(sessions).where(eq(sessions.tokenHash, sha256(token)));
  res.clearCookie(COOKIE_NAME, { httpOnly: true, sameSite: "strict", secure: isProduction, path: "/api" });
}
