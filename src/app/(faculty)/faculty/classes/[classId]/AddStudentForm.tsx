"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Label } from "@/components/ui/Label";

function formatStudentNumber(raw: string): string {
  // Strip all non-digits, keep first 9
  const digits = raw.replace(/\D/g, "").slice(0, 9);
  if (digits.length === 0) return "";
  if (digits.length <= 4) return digits;
  if (digits.length < 9) return `${digits.slice(0, 4)}-${digits.slice(4)}`;
  // Exactly 9 digits — complete format
  return `${digits.slice(0, 4)}-${digits.slice(4, 9)}-LQ-0`;
}

export function AddStudentForm({
  classId,
  onSuccess,
}: {
  classId: string;
  onSuccess?: (name: string) => void;
}) {
  const router = useRouter();
  const [form, setForm] = useState({
    firstName: "", lastName: "", studentNumber: "",
    yearLevel: "4", email: "", password: "password123",
  });
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const snRef = useRef<HTMLInputElement>(null);

  function set(k: keyof typeof form) {
    return (e: React.ChangeEvent<HTMLInputElement>) =>
      setForm((prev) => ({ ...prev, [k]: e.target.value }));
  }

  function handleStudentNumber(e: React.ChangeEvent<HTMLInputElement>) {
    const formatted = formatStudentNumber(e.target.value);
    setForm((prev) => ({ ...prev, studentNumber: formatted }));
    // Keep cursor at end after formatting
    requestAnimationFrame(() => {
      const len = formatted.length;
      snRef.current?.setSelectionRange(len, len);
    });
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    // Pre-submit format validation
    if (!/^\d{4}-\d{5}-LQ-0$/.test(form.studentNumber)) {
      setError("Invalid format — must be YYYY-XXXXX-LQ-0");
      return;
    }
    setPending(true);
    setError(null);
    const res = await fetch(`/api/classes/${classId}/students`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(form),
    });
    setPending(false);
    if (!res.ok) {
      const d = await res.json().catch(() => ({}));
      setError(d.error ?? "Failed");
      return;
    }
    const name = `${form.lastName}, ${form.firstName}`;
    setForm((prev) => ({
      ...prev,
      firstName: "", lastName: "", studentNumber: "", email: "",
    }));
    if (onSuccess) {
      onSuccess(name);
    } else {
      router.refresh();
    }
  }

  return (
    <form onSubmit={submit} className="grid grid-cols-2 gap-4">
      {/* Row 1: Student Number + Year Level */}
      <div>
        <Label htmlFor="sn">Student #</Label>
        <input
          ref={snRef}
          id="sn"
          value={form.studentNumber}
          onChange={handleStudentNumber}
          required
          placeholder="2025-12345-LQ-0"
          className="flex h-9 w-full rounded-md border border-slate-200 bg-white px-3 py-1 text-sm shadow-xs transition-colors placeholder:text-slate-400 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-slate-400 disabled:cursor-not-allowed disabled:opacity-50"
        />
        <p className="mt-1 text-xs text-slate-400">Format: 2025-12345-LQ-0</p>
      </div>
      <div>
        <Label htmlFor="yl">Year Level</Label>
        <Input id="yl" type="number" min={1} max={6} value={form.yearLevel} onChange={set("yearLevel")} required />
      </div>

      {/* Row 2: First Name + Last Name */}
      <div>
        <Label htmlFor="fn">First Name</Label>
        <Input id="fn" value={form.firstName} onChange={set("firstName")} required />
      </div>
      <div>
        <Label htmlFor="ln">Last Name</Label>
        <Input id="ln" value={form.lastName} onChange={set("lastName")} required />
      </div>

      {/* Row 3: Email (optional) — full width */}
      <div className="col-span-2">
        <Label htmlFor="em">Email (optional)</Label>
        <Input id="em" type="email" value={form.email} onChange={set("email")} />
      </div>

      {/* Row 4: Password — full width */}
      <div className="col-span-2">
        <Label htmlFor="pw">Password</Label>
        <Input id="pw" type="password" value={form.password} onChange={set("password")} required />
      </div>

      {/* Row 5: Submit + error — full width */}
      <div className="col-span-2 flex items-center gap-3">
        <Button type="submit" disabled={pending}>{pending ? "Saving…" : "Add student"}</Button>
        {error && <span className="text-sm text-red-600">{error}</span>}
      </div>
    </form>
  );
}
