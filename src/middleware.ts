import { NextRequest, NextResponse } from "next/server";
import { verifySessionToken } from "@/lib/auth";
import { SESSION_COOKIE } from "@/lib/session";

const PROTECTED_UI = [/^\/faculty(\/|$)/, /^\/student(\/|$)/, /^\/admin(\/|$)/];
const PROTECTED_API = [/^\/api\/(classes|exams|attempts|academic-years)(\/|$)/];

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const needsAuth =
    PROTECTED_UI.some((r) => r.test(pathname)) ||
    PROTECTED_API.some((r) => r.test(pathname));
  if (!needsAuth) return NextResponse.next();

  const token = req.cookies.get(SESSION_COOKIE)?.value;
  const payload = await verifySessionToken(token);
  if (payload) return NextResponse.next();

  if (PROTECTED_API.some((r) => r.test(pathname))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const url = req.nextUrl.clone();
  url.pathname = "/login";
  url.searchParams.set("next", pathname);
  return NextResponse.redirect(url);
}

export const config = {
  matcher: [
    "/faculty/:path*",
    "/student/:path*",
    "/admin/:path*",
    "/api/classes/:path*",
    "/api/exams/:path*",
    "/api/attempts/:path*",
    "/api/academic-years/:path*",
  ],
};
