import argon2 from "argon2";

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
