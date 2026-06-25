import type { ReactNode } from "react";

export default function JoinLayout({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-screen bg-slate-50 dark:bg-zinc-900 flex items-center justify-center px-4 py-16">
      <div className="w-full max-w-lg">{children}</div>
    </div>
  );
}
