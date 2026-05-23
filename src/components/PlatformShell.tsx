import { ReactNode } from "react";
import Link from "next/link";
import { AccountMenu } from "./AccountMenu";

interface Props {
  name: string;
  role: string;
  nav: ReactNode;
  /** Optional trailing slot — e.g. notification bell */
  trailing?: ReactNode;
  children: ReactNode;
}

/**
 * Unified one-bar shell used by Faculty, Student, and Admin layouts.
 * Structure: [Logo]  [Nav tabs — center]  [Bell?]  [Avatar ▾ dropdown]
 */
export function PlatformShell({ name, role, nav, trailing, children }: Props) {
  return (
    <div className="min-h-screen bg-[#F0F4FA]">
      {/* ── Top bar ────────────────────────────────────────── */}
      <header className="sticky top-0 z-20 bg-white/95 backdrop-blur-sm border-b border-slate-100">
        <div className="max-w-5xl mx-auto px-4 h-14 flex items-center gap-4">

          {/* Brand — always left */}
          <Link href="/" className="flex items-center gap-2 shrink-0 mr-2">
            <span className="flex items-center justify-center w-7 h-7 rounded-lg bg-indigo-600 text-white font-bold text-sm select-none">
              A
            </span>
            <span className="font-semibold text-slate-900 tracking-tight hidden sm:block">
              AUDITLY
            </span>
          </Link>

          {/* Nav tabs — flex-1 so they fill the middle */}
          <div className="flex-1 flex items-center justify-center min-w-0">
            {nav}
          </div>

          {/* Right cluster: bell (optional) + account dropdown */}
          <div className="flex items-center gap-1.5 shrink-0">
            {trailing}
            <AccountMenu name={name} role={role} />
          </div>

        </div>
      </header>

      {/* ── Page canvas ────────────────────────────────────── */}
      <main className="max-w-5xl mx-auto px-4 py-8">
        {children}
      </main>
    </div>
  );
}
