"use client";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";

export function AppHeader({ name, role }: { name: string; role: string }) {
  const router = useRouter();
  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  }
  return (
    <header className="border-b border-slate-200 bg-white">
      <div className="max-w-6xl mx-auto px-6 py-3 flex items-center justify-between">
        <div className="font-semibold">AUDITLY</div>
        <div className="flex items-center gap-3">
          <span className="text-sm text-slate-600">{name} ({role})</span>
          <Button variant="secondary" size="sm" onClick={logout}>Sign out</Button>
        </div>
      </div>
    </header>
  );
}
