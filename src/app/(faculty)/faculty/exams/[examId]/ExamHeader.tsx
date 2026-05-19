"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";

type Status = "DRAFT" | "PUBLISHED" | "CLOSED";

export function ExamHeader({ examId, status }: { examId: string; status: Status }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [err, setErr] = useState<string | null>(null);

  async function setStatus(next: Status) {
    setErr(null);
    const res = await fetch(`/api/exams/${examId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: next }),
    });
    if (!res.ok) {
      const d = await res.json().catch(() => ({}));
      setErr(d.error ?? "Failed");
      return;
    }
    start(() => router.refresh());
  }

  return (
    <div className="flex items-center gap-3">
      <span className={`text-xs px-2 py-1 rounded-full ${
        status === "DRAFT" ? "bg-slate-200" :
        status === "PUBLISHED" ? "bg-green-100 text-green-800" :
        "bg-slate-300"}`}>{status}</span>
      {status === "DRAFT" && <Button size="sm" onClick={() => setStatus("PUBLISHED")} disabled={pending}>Publish</Button>}
      {status === "PUBLISHED" && <Button size="sm" variant="secondary" onClick={() => setStatus("CLOSED")} disabled={pending}>Close</Button>}
      {err && <span className="text-sm text-red-600">{err}</span>}
    </div>
  );
}
