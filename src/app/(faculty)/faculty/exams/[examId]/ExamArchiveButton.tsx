"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";

export function ExamArchiveButton({ examId, classId }: { examId: string; classId: string }) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function archive() {
    setPending(true);
    setError(null);
    try {
      const res = await fetch(`/api/exams/${examId}/archive`, { method: "POST" });
      if (!res.ok) throw new Error("Failed to archive exam");
      router.push(`/faculty/classes/${classId}`);
    } catch {
      setError("Archive failed. Try again.");
      setConfirming(false);
    } finally {
      setPending(false);
    }
  }

  if (confirming) {
    return (
      <div className="flex items-center gap-2 flex-wrap">
        <span className="text-xs text-slate-600">Archive this exam? It will be hidden from your active exam list.</span>
        <button
          onClick={archive}
          disabled={pending}
          className="text-xs font-medium text-red-600 hover:text-red-700 transition-colors disabled:opacity-50"
        >
          {pending ? "Archiving…" : "Confirm"}
        </button>
        <button
          onClick={() => setConfirming(false)}
          disabled={pending}
          className="text-xs text-slate-400 hover:text-slate-600 transition-colors disabled:opacity-50"
        >
          Cancel
        </button>
        {error && <p className="text-xs text-red-500 w-full mt-0.5">{error}</p>}
      </div>
    );
  }

  return (
    <button
      onClick={() => setConfirming(true)}
      className="text-xs text-slate-400 hover:text-slate-600 transition-colors"
    >
      Archive exam
    </button>
  );
}
