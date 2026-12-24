// Sign-in sessions: a signed cookie the browser can't read. Who the person is and
// what they may do is looked up in the database on every request.
import { SignJWT, jwtVerify, type JWTPayload } from "jose";
import { tx } from "./db.server";

export const SESSION = "lt_session";
export const FLOW = "lt_flow";
export const SESSION_SECONDS = 12 * 60 * 60;

export type Member = {
  id: string;
  email: string;
  first_name: string;
  last_name: string;
  initials: string;
  isAdmin: boolean;
};

const NEEDED = ["ENTRA_TENANT_ID", "ENTRA_CLIENT_ID", "ENTRA_CLIENT_SECRET", "ADMIN_EMAILS"];

export function missingSettings(): string[] {
  const missing = NEEDED.filter((name) => !process.env[name]?.trim());
  if (!process.env["DATABASE_URL"] && !process.env["POSTGRES_URL"]) missing.push("DATABASE_URL");
  return missing;
}

async function key(use: string) {
  const secret = process.env["ENTRA_CLIENT_SECRET"];
  if (!secret) throw new Error("Sign-in is not configured.");
  const bytes = new TextEncoder().encode(`logitrak:${use}:${secret}`);
  return new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
}

export async function seal(payload: JWTPayload, use: string, seconds: number) {
  return new SignJWT(payload)
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(Math.floor(Date.now() / 1000) + seconds)
    .sign(await key(use));
}

export async function unseal(token: string, use: string): Promise<JWTPayload | null> {
  if (!token) return null;
  try {
    return (await jwtVerify(token, await key(use), { algorithms: ["HS256"] })).payload;
  } catch {
    return null;
  }
}

export function readCookie(request: Request, name: string): string {
  for (const part of (request.headers.get("cookie") ?? "").split(";")) {
    const i = part.indexOf("=");
    if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
  return "";
}

export const cookie = (name: string, value: string, maxAge: number) =>
  `${name}=${value}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;

/** People in ADMIN_EMAILS are always admins and can't be locked out. */
export const isOwner = (email: string | null) =>
  Boolean(email) &&
  (process.env["ADMIN_EMAILS"] ?? "")
    .toLowerCase()
    .split(/[\s,;]+/)
    .includes((email ?? "").toLowerCase());

/** The signed-in person, or null when signed out or without access. */
export async function currentMember(request: Request): Promise<Member | null> {
  const session = await unseal(readCookie(request, SESSION), "session");
  if (!session?.sub) return null;
  const { rows } = await tx((c) =>
    c.query(
      `select id, email, first_name, last_name, initials, role, is_active
         from members where id = $1 and entra_oid is not null`,
      [session.sub],
    ),
  );
  const row = rows[0];
  if (!row || !(row.is_active || isOwner(row.email))) return null;
  return {
    id: row.id,
    email: row.email,
    first_name: row.first_name,
    last_name: row.last_name,
    initials: row.initials,
    isAdmin: row.role === "admin" || isOwner(row.email),
  };
}
