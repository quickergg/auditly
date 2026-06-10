"use client";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Label } from "@/components/ui/Label";

type Props = {
  userId: string;
  firstName: string;
  lastName: string;
  studentNumber: string;
  yearLevel: number;
  email: string;
  onClose: () => void;
  onSaved: () => void;
};

export function EditStudentModal({
  userId,
  firstName: initFirst,
  lastName: initLast,
  studentNumber: initSN,
  yearLevel: initYL,
  email: initEmail,
  onClose,
  onSaved,
}: Props) {
  const [firstName, setFirstName] = useState(initFirst);
  const [lastName, setLastName] = useState(initLast);
  const [studentNumber, setStudentNumber] = useState(initSN);
  const [yearLevel, setYearLevel] = useState(String(initYL));
  const [email, setEmail] = useState(initEmail);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [onClose]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setPending(true);
    setError(null);
    try {
      const res = await fetch(`/api/users/${userId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ firstName, lastName, studentNumber, yearLevel: Number(yearLevel), email }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        setError(d.error ?? "Failed to save changes.");
        return;
      }
      onSaved();
    } finally {
      setPending(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 backdrop-blur-[1px] px-4"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className="w-full max-w-md bg-white dark:bg-zinc-800 rounded-2xl shadow-card-hover ring-1 ring-black/5 dark:ring-zinc-700 animate-in">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 dark:border-zinc-700">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-zinc-100">Edit Student</h2>
            <p className="text-xs text-slate-400 mt-0.5">{initLast}, {initFirst}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex items-center justify-center w-7 h-7 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 dark:hover:bg-zinc-700 transition-colors"
            aria-label="Close"
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>
        <div className="px-5 py-5">
          <form onSubmit={submit} className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label htmlFor="es-first">First Name</Label>
                <Input id="es-first" value={firstName} onChange={(e) => setFirstName(e.target.value)} required />
              </div>
              <div>
                <Label htmlFor="es-last">Last Name</Label>
                <Input id="es-last" value={lastName} onChange={(e) => setLastName(e.target.value)} required />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label htmlFor="es-sn">Student Number</Label>
                <Input id="es-sn" value={studentNumber} onChange={(e) => setStudentNumber(e.target.value)} required />
              </div>
              <div>
                <Label htmlFor="es-yl">Year Level</Label>
                <Input
                  id="es-yl"
                  type="number"
                  min={1}
                  max={4}
                  value={yearLevel}
                  onChange={(e) => setYearLevel(e.target.value)}
                  required
                />
              </div>
            </div>
            <div>
              <Label htmlFor="es-email">Email</Label>
              <Input id="es-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
            </div>
            <div className="flex items-center gap-3 pt-1">
              <Button type="submit" disabled={pending}>
                {pending ? "Saving…" : "Save changes"}
              </Button>
              <Button type="button" variant="ghost" onClick={onClose}>Cancel</Button>
              {error && <span className="text-sm text-red-600">{error}</span>}
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
