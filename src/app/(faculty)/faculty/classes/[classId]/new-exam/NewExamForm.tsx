"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Label } from "@/components/ui/Label";
import { FormField } from "@/components/ui/FormField";

export function NewExamForm({ classId }: { classId: string }) {
  const router = useRouter();
  const [title, setTitle] = useState("Qualifying Exam");
  const [instructions, setInstructions] = useState("");
  const [pp, setPp] = useState("75");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setPending(true);
    setError(null);
    const res = await fetch("/api/exams", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ classId, title, instructions, passingPercent: Number(pp) }),
    });
    setPending(false);
    if (!res.ok) {
      const d = await res.json().catch(() => ({}));
      setError(d.error ?? "Failed");
      return;
    }
    const { exam } = await res.json();
    router.push(`/faculty/exams/${exam.id}`);
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <FormField label="Title" htmlFor="title" required>
        <Input id="title" value={title} onChange={(e) => setTitle(e.target.value)} required />
      </FormField>
      <FormField label="Instructions (optional)" htmlFor="instructions">
        <textarea id="instructions" value={instructions} onChange={(e) => setInstructions(e.target.value)}
          rows={3}
          className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
      </FormField>
      <FormField label="Passing percent" htmlFor="pp">
        <Input id="pp" type="number" min={1} max={100} value={pp} onChange={(e) => setPp(e.target.value)} />
      </FormField>
      {error && <p className="text-sm text-red-600">{error}</p>}
      <Button type="submit" disabled={pending} className="w-full">{pending ? "Creating…" : "Create Exam"}</Button>
    </form>
  );
}
