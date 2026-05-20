import { describe, it, expect } from "vitest";
import { signSessionToken, verifySessionToken } from "@/lib/auth";
import { hashPassword, verifyPassword } from "@/lib/password";

describe("password hashing", () => {
  it("round-trips a password", async () => {
    const hash = await hashPassword("hunter2");
    expect(await verifyPassword("hunter2", hash)).toBe(true);
    expect(await verifyPassword("wrong", hash)).toBe(false);
  });
});

describe("session token", () => {
  it("signs and verifies", async () => {
    const token = await signSessionToken({ sub: "user-1", role: "FACULTY" });
    const payload = await verifySessionToken(token);
    expect(payload?.sub).toBe("user-1");
    expect(payload?.role).toBe("FACULTY");
  });

  it("returns null for a tampered token", async () => {
    const token = await signSessionToken({ sub: "user-1", role: "FACULTY" });
    expect(await verifySessionToken(token + "x")).toBeNull();
  });

  it("returns null for empty input", async () => {
    expect(await verifySessionToken("")).toBeNull();
    expect(await verifySessionToken(undefined)).toBeNull();
  });
});
