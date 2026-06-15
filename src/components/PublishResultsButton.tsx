"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";

interface PublishResultsButtonProps {
  examId: string;
  studentCount: number;
}

export function PublishResultsButton({ examId, studentCount }: PublishResultsButtonProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handlePublish() {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/exams/${examId}/publish`, { method: "POST" });
      const data = await res.json().catch(() => ({})) as { status?: string; error?: string };
      if (!res.ok) {
        setError(data.error ?? "Failed to publish results. Please try again.");
        setLoading(false);
        return;
      }
      setLoading(false);
      setOpen(false);
      router.refresh();
    } catch {
      setError("Network error. Please check your connection and try again.");
      setLoading(false);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex items-center gap-1.5 text-sm font-medium bg-brand-600 text-white px-3 py-1.5 rounded-lg hover:bg-brand-700 transition-colors shadow-sm"
      >
        <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8" />
        </svg>
        Publish Results
      </button>

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 backdrop-blur-sm">
          <div className="bg-white dark:bg-zinc-900 rounded-2xl shadow-xl max-w-sm w-full mx-4 p-6">
            <h2 className="text-base font-semibold text-slate-900 dark:text-zinc-100 mb-2">
              Publish Results?
            </h2>
            <p className="text-sm text-slate-600 dark:text-zinc-400 mb-4">
              This will make exam results and assessments visible to all students simultaneously.
              {studentCount > 0 && (
                <> A notification will be sent to{" "}
                <span className="font-semibold text-slate-900 dark:text-zinc-100">{studentCount}</span>{" "}
                student{studentCount !== 1 ? "s" : ""} who have submitted.</>
              )}{" "}
              This action cannot be undone.
            </p>
            {error && (
              <p className="text-sm text-red-600 bg-red-50 rounded-lg px-3 py-2 mb-3">{error}</p>
            )}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => { setOpen(false); setError(null); }}
                disabled={loading}
                className="px-4 py-2 text-sm font-medium text-slate-600 hover:text-slate-800 border border-slate-200 rounded-lg disabled:opacity-50 transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handlePublish}
                disabled={loading}
                className="px-4 py-2 text-sm font-medium bg-brand-600 text-white rounded-lg hover:bg-brand-700 disabled:opacity-50 transition-colors"
              >
                {loading ? "Publishing…" : "Confirm Publish"}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
