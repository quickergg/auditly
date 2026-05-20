import { NextRequest } from "next/server";

export function jsonReq(url: string, method: string, body?: unknown, cookie?: string): NextRequest {
  const headers = new Headers({ "Content-Type": "application/json" });
  if (cookie) headers.set("cookie", cookie);
  return new NextRequest(new URL(url, "http://localhost"), {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

export function captureSessionCookie(res: Response): string {
  const ck = (res as unknown as { cookies?: { get(name: string): { value: string } | undefined } }).cookies;
  if (ck) {
    const c = ck.get("auditly_session");
    if (c?.value) {
      globalThis.__TEST_COOKIES__["auditly_session"] = c.value;
      return `auditly_session=${c.value}`;
    }
  }
  const set = res.headers.get("set-cookie");
  if (!set) return "";
  const m = set.match(/auditly_session=([^;]+)/);
  if (m) {
    globalThis.__TEST_COOKIES__["auditly_session"] = m[1];
    return `auditly_session=${m[1]}`;
  }
  return "";
}

export function clearTestCookies() {
  globalThis.__TEST_COOKIES__ = {};
}
