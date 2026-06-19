"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";

type Status = "DRAFT" | "PUBLISHED" | "CLOSED";

interface Props {
  examId: string;
  status: Status;
  questionCount: number;
  totalItems: number;
}

export function ExamHeader({ examId, status, questionCount, totalItems }: Props) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [err, setErr] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<"publish" | "close" | null>(null);

  const questionsReady = questionCount >= totalItems;

  async function setStatus(next: Status) {
    setErr(null);
    setConfirming(null);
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
    <div className="flex flex-col items-end gap-2">
      <div className="flex items-center gap-3">
        <span
          className={`text-xs px-2 py-1 rounded-full ${
            status === "DRAFT"
              ? "bg-slate-200 text-slate-700"
              : status === "PUBLISHED"
              ? "bg-green-100 text-green-800"
              : "bg-slate-300 text-slate-700"
          }`}
        >
          {status === "PUBLISHED" ? "Active" : status === "DRAFT" ? "Draft" : "Closed"}
        </span>

        {status === "DRAFT" && confirming !== "publish" && (
          <Button
            size="sm"
            disabled={pending}
            onClick={() => {
              if (!questionsReady) {
                setErr(
                  `Complete all ${totalItems} questions before activating (${questionCount} entered).`
                );
                return;
              }
              setConfirming("publish");
            }}
          >
            Activate
          </Button>
        )}

        {status === "DRAFT" && confirming === "publish" && (
          <div className="flex items-center gap-2">
            <span className="text-xs text-slate-600">Activate exam? This locks questions.</span>
            <Button size="sm" onClick={() => setStatus("PUBLISHED")} disabled={pending}>
              Confirm
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setConfirming(null)} disabled={pending}>
              Cancel
            </Button>
          </div>
        )}

        {status === "PUBLISHED" && confirming !== "close" && (
          <Button
            size="sm"
            variant="secondary"
            disabled={pending}
            onClick={() => setConfirming("close")}
          >
            Close
          </Button>
        )}

        {status === "PUBLISHED" && confirming === "close" && (
          <div className="flex items-center gap-2">
            <span className="text-xs text-slate-600">Close exam? No more answers can be encoded.</span>
            <Button size="sm" variant="secondary" onClick={() => setStatus("CLOSED")} disabled={pending}>
              Confirm
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setConfirming(null)} disabled={pending}>
              Cancel
            </Button>
          </div>
        )}
      </div>

      {err && <span className="text-xs text-red-600 max-w-xs text-right">{err}</span>}
    </div>
  );
}
