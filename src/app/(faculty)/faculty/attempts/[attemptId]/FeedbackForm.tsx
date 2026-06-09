"use client";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { FormField } from "@/components/ui/FormField";
import { CardFooter } from "@/components/ui/Card";

type Props = {
  attemptId: string;
  initial: {
    remarks?: string | null;
    recommendations?: string | null;
    remediation?: string | null;
  } | null;
};

export function FeedbackForm({ attemptId, initial }: Props) {
  const [remarks, setRemarks] = useState(initial?.remarks ?? "");
  const [recommendations, setRecommendations] = useState(initial?.recommendations ?? "");
  const [remediation, setRemediation] = useState(initial?.remediation ?? "");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");

  // Auto-reset the "Saved" confirmation after 3 seconds
  useEffect(() => {
    if (!saved) return;
    const t = setTimeout(() => setSaved(false), 3000);
    return () => clearTimeout(t);
  }, [saved]);

  async function save() {
    setSaving(true);
    setError("");
    setSaved(false);
    try {
      const res = await fetch(`/api/attempts/${attemptId}/feedback`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          remarks: remarks || undefined,
          recommendations: recommendations || undefined,
          remediation: remediation || undefined,
        }),
      });
      if (!res.ok) throw new Error("Save failed");
      setSaved(true);
    } catch {
      setError("Failed to save feedback.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-3">
      <FormField label="Remarks" htmlFor="fb-remarks">
        <textarea
          id="fb-remarks"
          rows={3}
          className="w-full rounded-lg border border-slate-200 hover:border-slate-300 focus:outline-none focus:ring-2 focus:ring-brand-100 focus:border-brand-400 px-3 py-2 text-sm transition-colors min-h-[80px] resize-y"
          value={remarks}
          onChange={(e) => { setRemarks(e.target.value); setSaved(false); }}
          placeholder="Overall observations…"
        />
      </FormField>
      <FormField label="Recommendations" htmlFor="fb-recommendations">
        <textarea
          id="fb-recommendations"
          rows={3}
          className="w-full rounded-lg border border-slate-200 hover:border-slate-300 focus:outline-none focus:ring-2 focus:ring-brand-100 focus:border-brand-400 px-3 py-2 text-sm transition-colors min-h-[80px] resize-y"
          value={recommendations}
          onChange={(e) => { setRecommendations(e.target.value); setSaved(false); }}
          placeholder="Suggested next steps…"
        />
      </FormField>
      <FormField label="Remediation Notes" htmlFor="fb-remediation">
        <textarea
          id="fb-remediation"
          rows={3}
          className="w-full rounded-lg border border-slate-200 hover:border-slate-300 focus:outline-none focus:ring-2 focus:ring-brand-100 focus:border-brand-400 px-3 py-2 text-sm transition-colors min-h-[80px] resize-y"
          value={remediation}
          onChange={(e) => { setRemediation(e.target.value); setSaved(false); }}
          placeholder="Specific topics to revisit…"
        />
      </FormField>
      {error && <span className="text-sm text-red-600">{error}</span>}
      {saved && (
        <p className="flex items-center gap-1.5 text-sm text-emerald-600">
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <polyline points="20 6 9 17 4 12" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          Feedback saved
        </p>
      )}
      <CardFooter className="-mx-5 -mb-5 mt-4">
        <Button className="w-full" onClick={save} disabled={saving}>
          {saving ? "Saving…" : "Save Feedback"}
        </Button>
      </CardFooter>
    </div>
  );
}
