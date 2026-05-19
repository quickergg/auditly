import argon2 from "argon2";
import { SignJWT, jwtVerify } from "jose";

const SECRET = new TextEncoder().encode(
  process.env.AUTH_SECRET ?? "dev-secret-please-rotate-in-prod-32ch"
);
const ALG = "HS256";
const TOKEN_TTL = "7d";

export type Role = "ADMIN" | "FACULTY" | "STUDENT";
export type SessionPayload = { sub: string; role: Role };

export async function hashPassword(pw: string): Promise<string> {
  return argon2.hash(pw);
}

export async function verifyPassword(pw: string, hash: string): Promise<boolean> {
  try {
    return await argon2.verify(hash, pw);
  } catch {
    return false;
  }
}

export async function signSessionToken(payload: SessionPayload): Promise<string> {
  return await new SignJWT({ sub: payload.sub, role: payload.role })
    .setProtectedHeader({ alg: ALG })
    .setIssuedAt()
    .setExpirationTime(TOKEN_TTL)
    .sign(SECRET);
}

export async function verifySessionToken(token: string | undefined | null): Promise<SessionPayload | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, SECRET, { algorithms: [ALG] });
    if (typeof payload.sub !== "string") return null;
    if (payload.role !== "ADMIN" && payload.role !== "FACULTY" && payload.role !== "STUDENT") return null;
    return { sub: payload.sub, role: payload.role };
  } catch {
    return null;
  }
}
