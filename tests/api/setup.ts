import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { vi } from "vitest";

// 1) Temp SQLite DB
const file = path.resolve(process.cwd(), `tmp/test-${process.pid}-${Date.now()}.db`);
fs.mkdirSync(path.dirname(file), { recursive: true });
const url = `file:${file.replace(/\\/g, "/")}`;
process.env.DATABASE_URL = url;
execSync("npx prisma migrate deploy", {
  env: { ...process.env, DATABASE_URL: url },
  stdio: "ignore",
});

// 2) Mock next/headers cookies() to read from a per-test global.
//    Tests set `setTestCookie(name, value)` before calling a route handler.
declare global {
  // eslint-disable-next-line no-var
  var __TEST_COOKIES__: Record<string, string>;
  // eslint-disable-next-line no-var
  var __TEST_DB_FILE__: string;
}
globalThis.__TEST_COOKIES__ = {};
globalThis.__TEST_DB_FILE__ = file;

vi.mock("next/headers", () => ({
  cookies: () => ({
    get: (name: string) => {
      const v = globalThis.__TEST_COOKIES__[name];
      return v === undefined ? undefined : { name, value: v };
    },
    set: () => {},
    delete: () => {},
    has: (name: string) => globalThis.__TEST_COOKIES__[name] !== undefined,
  }),
}));
