import type { Role } from "../db/schema.types.js";

export type AuthUser = {
  id: string;
  fullName: string;
  email: string;
  role: Role;
};

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
      sessionInfo?: { tokenHash: string; csrfToken: string };
    }
  }
}
