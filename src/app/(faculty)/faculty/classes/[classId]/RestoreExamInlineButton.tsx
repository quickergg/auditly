"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";

export function RestoreExamInlineButton({ examId }: { examId: string }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  async function restore() {
    setPending(true);
    await fetch(`/api/exams/${examId}/restore`, { method: "POST" });
    router.push("?tab=archived");
    router.refresh();
  }
  return (
    <button
      onClick={restore}
      disabled={pending}
      className="text-xs text-brand-600 hover:text-brand-700 dark:text-brand-400 disabled:opacity-50"
    >
      {pending ? "Restoring…" : "Restore"}
    </button>
  );
}
