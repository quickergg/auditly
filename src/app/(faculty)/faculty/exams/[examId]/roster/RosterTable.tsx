"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/Table";

type Row = {
  studentId: string;
  studentNumber: string;
  firstName: string;
  lastName: string;
  attempt: { id: string; status: "IN_PROGRESS"|"SUBMITTED"; score: number|null; percent: number|null; passed: boolean|null } | null;
};

export function RosterTable({ examId, examStatus, rows }: { examId: string; examStatus: "DRAFT"|"PUBLISHED"|"CLOSED"; rows: Row[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  async function startAttempt(studentId: string) {
    setBusy(studentId); setErr(null);
    const res = await fetch(`/api/exams/${examId}/attempts`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ studentId }),
    });
    setBusy(null);
    if (!res.ok) {
      const d = await res.json().catch(() => ({}));
      setErr(d.error ?? "Failed");
      return;
    }
    const { attempt } = await res.json();
    router.push(`/faculty/attempts/${attempt.id}`);
  }

  return (
    <div className="space-y-2">
      {err && <p className="text-sm text-red-600">{err}</p>}
      <div className="overflow-x-auto">
        <Table>
          <THead>
            <TR>
              <TH>Student #</TH><TH>Name</TH><TH>Status</TH><TH>Score</TH><TH>Action</TH>
            </TR>
          </THead>
          <TBody>
            {rows.map((r) => (
              <TR key={r.studentId}>
                <TD>{r.studentNumber}</TD>
                <TD>{r.lastName}, {r.firstName}</TD>
                <TD>
                  {r.attempt
                    ? <span className={`text-xs px-2 py-0.5 rounded-full ${r.attempt.status === "SUBMITTED" ? "bg-green-100 text-green-800" : "bg-slate-200"}`}>{r.attempt.status}</span>
                    : <span className="text-xs text-slate-400">No attempt</span>}
                </TD>
                <TD>
                  {r.attempt?.status === "SUBMITTED"
                    ? <>{r.attempt.score}/{75} ({r.attempt.percent?.toFixed(1)}%) {r.attempt.passed ? <span className="text-green-700">PASS</span> : <span className="text-red-700">FAIL</span>}</>
                    : <span className="text-slate-400">—</span>}
                </TD>
                <TD>
                  {r.attempt
                    ? <Link href={`/faculty/attempts/${r.attempt.id}`}><Button size="sm" variant="secondary">{r.attempt.status === "SUBMITTED" ? "Review" : "Continue"}</Button></Link>
                    : <Button size="sm" disabled={examStatus !== "PUBLISHED" || busy === r.studentId} onClick={() => startAttempt(r.studentId)}>
                        {busy === r.studentId ? "Starting…" : "Enter answers"}
                      </Button>}
                </TD>
              </TR>
            ))}
          </TBody>
        </Table>
      </div>
    </div>
  );
}
