"use client";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Label } from "@/components/ui/Label";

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
      <div>
        <Label htmlFor="fb-remarks">Remarks</Label>
        <textarea
          id="fb-remarks"
          rows={3}
          className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          value={remarks}
          onChange={(e) => { setRemarks(e.target.value); setSaved(false); }}
          placeholder="Overall observations…"
        />
      </div>
      <div>
        <Label htmlFor="fb-recommendations">Recommendations</Label>
        <textarea
          id="fb-recommendations"
          rows={3}
          className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          value={recommendations}
          onChange={(e) => { setRecommendations(e.target.value); setSaved(false); }}
          placeholder="Suggested next steps…"
        />
      </div>
      <div>
        <Label htmlFor="fb-remediation">Remediation Notes</Label>
        <textarea
          id="fb-remediation"
          rows={3}
          className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          value={remediation}
          onChange={(e) => { setRemediation(e.target.value); setSaved(false); }}
          placeholder="Specific topics to revisit…"
        />
      </div>
      <div className="flex items-center gap-3">
        <Button onClick={save} disabled={saving}>
          {saving ? "Saving…" : "Save feedback"}
        </Button>
        {saved && (
          <span className="text-sm text-green-600 transition-opacity">
            Saved — student can now view this.
          </span>
        )}
        {error && <span className="text-sm text-red-600">{error}</span>}
      </div>
    </div>
  );
}
