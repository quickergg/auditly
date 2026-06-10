"use client";
import { useRouter } from "next/navigation";

interface Props {
  name: string;
  role: string;
  showLogo?: boolean;
}

export function AppHeader({ name, role, showLogo = false }: Props) {
  const router = useRouter();
  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  }

  return (
    <header className="sticky top-0 z-20 flex h-14 items-center justify-between border-b border-slate-100 dark:border-zinc-700 bg-white/95 dark:bg-zinc-900/95 backdrop-blur-sm px-6">
      {showLogo && (
        <div className="flex items-center gap-2">
          <span className="flex items-center justify-center w-7 h-7 rounded-lg bg-brand-600 text-white font-bold text-sm">A</span>
          <span className="font-semibold text-slate-900 dark:text-zinc-100 tracking-tight">AUDITLY</span>
        </div>
      )}
      {!showLogo && <div />}
      <div className="flex items-center gap-3">
        <div className="text-right hidden sm:block">
          <p className="text-sm font-medium text-slate-700 dark:text-zinc-300 leading-none">{name}</p>
          <p className="text-xs text-slate-400 dark:text-zinc-500 mt-0.5">{role}</p>
        </div>
        <button
          onClick={logout}
          className="text-xs text-slate-500 dark:text-zinc-400 hover:text-slate-800 dark:hover:text-zinc-100 border border-slate-200 dark:border-zinc-600 px-3 py-1.5 rounded-lg hover:bg-slate-50 dark:hover:bg-zinc-800 transition-colors"
        >
          Sign out
        </button>
      </div>
    </header>
  );
}
