"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Card, CardBody } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/EmptyState";

type Schedule = {
  id: string;
  entityType: string;
  entityId: string;
  format: string;
  academicYear: string | null;
  frequency: string;
  nextRunAt: Date | null;
  lastRunAt: Date | null;
  lastError: string | null;
  isActive: boolean;
  createdAt: Date;
};

const ENTITY_TYPES = ["exam", "class", "student"] as const;
const FORMATS = ["pdf", "excel"] as const;
const FREQUENCIES = ["ONCE", "DAILY", "WEEKLY", "MONTHLY"] as const;

function statusBadge(s: Schedule) {
  if (s.lastError) return <Badge variant="danger">Error</Badge>;
  if (!s.isActive) return <Badge variant="default">Completed</Badge>;
  return <Badge variant="success">Active</Badge>;
}

function fmtDate(d: Date | null) {
  if (!d) return "—";
  return new Date(d).toLocaleString("en-PH", {
    month: "short", day: "numeric", year: "numeric",
    hour: "2-digit", minute: "2-digit",
  });
}

const DEFAULT_FORM = {
  entityType: "exam" as string,
  entityId: "",
  format: "pdf" as string,
  frequency: "DAILY" as string,
  nextRunAt: "",
  academicYear: "",
};

export function ScheduledReportsShell({ schedules: initial }: { schedules: Schedule[] }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(DEFAULT_FORM);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [runStatus, setRunStatus] = useState<string | null>(null);

  function refresh() {
    startTransition(() => router.refresh());
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    setSubmitting(true);
    try {
      const body = {
        entityType: form.entityType,
        entityId: form.entityId.trim(),
        format: form.format,
        frequency: form.frequency,
        nextRunAt: new Date(form.nextRunAt).toISOString(),
        ...(form.academicYear.trim() ? { academicYear: form.academicYear.trim() } : {}),
      };
      const res = await fetch("/api/admin/reports/schedules", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        const text = await res.text();
        setFormError(text || "Failed to create schedule.");
        return;
      }
      setForm(DEFAULT_FORM);
      setShowForm(false);
      refresh();
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDelete(id: string) {
    if (!confirm("Delete this schedule? This cannot be undone.")) return;
    const res = await fetch(`/api/admin/reports/schedules/${id}`, { method: "DELETE" });
    if (!res.ok) {
      alert("Failed to delete schedule.");
      return;
    }
    refresh();
  }

  async function handleRunNow() {
    setRunStatus("Running…");
    try {
      const res = await fetch("/api/admin/reports/scheduler/run", { method: "POST" });
      if (!res.ok) {
        setRunStatus("Run failed.");
        return;
      }
      setRunStatus("Done — check Notifications for ready reports.");
      refresh();
    } catch {
      setRunStatus("Network error.");
    }
    setTimeout(() => setRunStatus(null), 6000);
  }

  return (
    <div className="space-y-4">
      {/* Header actions */}
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="primary" size="sm" onClick={() => setShowForm((v) => !v)}>
          {showForm ? "Cancel" : "+ New Schedule"}
        </Button>
        <Button variant="secondary" size="sm" onClick={handleRunNow} disabled={isPending}>
          Run Now
        </Button>
        {runStatus && (
          <span className="text-sm text-slate-600 dark:text-zinc-400">{runStatus}</span>
        )}
      </div>

      {/* Create form */}
      {showForm && (
        <Card>
          <CardBody>
            <h2 className="text-sm font-semibold text-slate-800 dark:text-zinc-100 mb-4">New Scheduled Report</h2>
            <form onSubmit={handleCreate} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {/* Entity type */}
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-zinc-400 mb-1">Report Type</label>
                <select
                  className="w-full text-sm border border-slate-200 dark:border-zinc-600 rounded-lg px-3 py-2 bg-white dark:bg-zinc-800 text-slate-900 dark:text-zinc-100"
                  value={form.entityType}
                  onChange={(e) => setForm((f) => ({ ...f, entityType: e.target.value }))}
                >
                  {ENTITY_TYPES.map((t) => (
                    <option key={t} value={t}>{t.charAt(0).toUpperCase() + t.slice(1)}</option>
                  ))}
                </select>
              </div>

              {/* Entity ID */}
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-zinc-400 mb-1">Entity ID</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. clxyz123abc"
                  className="w-full text-sm border border-slate-200 dark:border-zinc-600 rounded-lg px-3 py-2 bg-white dark:bg-zinc-800 text-slate-900 dark:text-zinc-100 placeholder:text-slate-400"
                  value={form.entityId}
                  onChange={(e) => setForm((f) => ({ ...f, entityId: e.target.value }))}
                />
              </div>

              {/* Format */}
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-zinc-400 mb-1">Format</label>
                <select
                  className="w-full text-sm border border-slate-200 dark:border-zinc-600 rounded-lg px-3 py-2 bg-white dark:bg-zinc-800 text-slate-900 dark:text-zinc-100"
                  value={form.format}
                  onChange={(e) => setForm((f) => ({ ...f, format: e.target.value }))}
                >
                  {FORMATS.map((f) => (
                    <option key={f} value={f}>{f.toUpperCase()}</option>
                  ))}
                </select>
              </div>

              {/* Frequency */}
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-zinc-400 mb-1">Frequency</label>
                <select
                  className="w-full text-sm border border-slate-200 dark:border-zinc-600 rounded-lg px-3 py-2 bg-white dark:bg-zinc-800 text-slate-900 dark:text-zinc-100"
                  value={form.frequency}
                  onChange={(e) => setForm((f) => ({ ...f, frequency: e.target.value }))}
                >
                  {FREQUENCIES.map((f) => (
                    <option key={f} value={f}>{f}</option>
                  ))}
                </select>
              </div>

              {/* First run at */}
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-zinc-400 mb-1">First Run At</label>
                <input
                  type="datetime-local"
                  required
                  className="w-full text-sm border border-slate-200 dark:border-zinc-600 rounded-lg px-3 py-2 bg-white dark:bg-zinc-800 text-slate-900 dark:text-zinc-100"
                  value={form.nextRunAt}
                  onChange={(e) => setForm((f) => ({ ...f, nextRunAt: e.target.value }))}
                />
              </div>

              {/* Academic year (optional) */}
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-zinc-400 mb-1">Academic Year <span className="font-normal text-slate-400">(optional)</span></label>
                <input
                  type="text"
                  placeholder="e.g. 2024-2025"
                  className="w-full text-sm border border-slate-200 dark:border-zinc-600 rounded-lg px-3 py-2 bg-white dark:bg-zinc-800 text-slate-900 dark:text-zinc-100 placeholder:text-slate-400"
                  value={form.academicYear}
                  onChange={(e) => setForm((f) => ({ ...f, academicYear: e.target.value }))}
                />
              </div>

              {/* Actions */}
              <div className="sm:col-span-2 flex items-center gap-3 pt-1">
                <Button type="submit" variant="primary" size="sm" disabled={submitting}>
                  {submitting ? "Saving…" : "Create Schedule"}
                </Button>
                <Button type="button" variant="ghost" size="sm" onClick={() => { setShowForm(false); setFormError(null); }}>
                  Cancel
                </Button>
                {formError && <span className="text-sm text-red-600 dark:text-red-400">{formError}</span>}
              </div>
            </form>
          </CardBody>
        </Card>
      )}

      {/* Schedule list */}
      {initial.length === 0 && !showForm ? (
        <Card>
          <CardBody>
            <EmptyState
              icon={
                <svg className="w-7 h-7" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <circle cx="12" cy="12" r="10" strokeWidth={1.5} />
                  <polyline points="12 6 12 12 16 14" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              }
              title="No scheduled reports"
              message="Create a schedule to automatically generate reports on a recurring basis."
            />
          </CardBody>
        </Card>
      ) : (
        <Card>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-100 dark:border-zinc-700">
                  {["Type", "Entity ID", "Format", "Frequency", "Next Run", "Last Run", "Status", ""].map((h) => (
                    <th key={h} className="text-left px-4 py-3 text-xs font-semibold text-slate-500 dark:text-zinc-400 uppercase tracking-wider whitespace-nowrap">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50 dark:divide-zinc-800">
                {initial.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50 dark:hover:bg-zinc-700/30 transition-colors">
                    <td className="px-4 py-3 font-medium text-slate-800 dark:text-zinc-200 capitalize">{s.entityType}</td>
                    <td className="px-4 py-3 text-slate-500 dark:text-zinc-400 font-mono text-xs max-w-[140px] truncate" title={s.entityId}>{s.entityId}</td>
                    <td className="px-4 py-3 text-slate-600 dark:text-zinc-300 uppercase text-xs font-medium">{s.format}</td>
                    <td className="px-4 py-3 text-slate-600 dark:text-zinc-300">{s.frequency}</td>
                    <td className="px-4 py-3 text-slate-500 dark:text-zinc-400 whitespace-nowrap">{fmtDate(s.nextRunAt)}</td>
                    <td className="px-4 py-3 text-slate-500 dark:text-zinc-400 whitespace-nowrap">{fmtDate(s.lastRunAt)}</td>
                    <td className="px-4 py-3">
                      {statusBadge(s)}
                      {s.lastError && (
                        <p className="text-xs text-red-500 mt-1 max-w-[200px] truncate" title={s.lastError}>{s.lastError}</p>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <Button
                        variant="danger"
                        size="xs"
                        onClick={() => handleDelete(s.id)}
                        disabled={isPending}
                      >
                        Delete
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}
