"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Label } from "@/components/ui/Label";

export function AddFacultyModal() {
  const router = useRouter();
  const successTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [open, setOpen] = useState(false);
  const [successName, setSuccessName] = useState<string | null>(null);
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [employeeId, setEmployeeId] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") handleClose();
    }
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  function handleClose() {
    if (successTimer.current) clearTimeout(successTimer.current);
    setOpen(false);
  }

  function handleOpen() {
    setFirstName(""); setLastName(""); setEmployeeId(""); setEmail(""); setPassword("");
    setError(null); setSuccessName(null);
    setOpen(true);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setPending(true);
    setError(null);
    try {
      const res = await fetch("/api/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role: "FACULTY", email, password, firstName, lastName, employeeId }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        setError(d.error ?? "Failed to add faculty.");
        return;
      }
      setSuccessName(`${lastName}, ${firstName}`);
      successTimer.current = setTimeout(() => {
        setSuccessName(null);
        setOpen(false);
        router.refresh();
      }, 1500);
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={handleOpen}
        className="inline-flex items-center gap-1.5 rounded-lg bg-brand-600 px-3 py-1.5 text-sm font-semibold text-white shadow-sm hover:bg-brand-700 active:bg-brand-800 transition-colors"
      >
        <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
        </svg>
        Add Faculty
      </button>

      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 backdrop-blur-[1px] px-4"
          onClick={(e) => { if (e.target === e.currentTarget) handleClose(); }}
        >
          <div className="w-full max-w-md bg-white dark:bg-zinc-800 rounded-2xl shadow-card-hover ring-1 ring-black/5 dark:ring-zinc-700 animate-in">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 dark:border-zinc-700">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-zinc-100">Add Faculty</h2>
              <button
                type="button"
                onClick={handleClose}
                className="flex items-center justify-center w-7 h-7 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 dark:hover:bg-zinc-700 transition-colors"
                aria-label="Close"
              >
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
            <div className="px-5 py-5">
              {successName ? (
                <div role="status" className="flex items-center gap-3 py-6 justify-center">
                  <div className="flex h-10 w-10 items-center justify-center rounded-full bg-green-100">
                    <svg className="w-5 h-5 text-green-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                    </svg>
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-slate-900 dark:text-zinc-100">Faculty added</p>
                    <p className="text-xs text-slate-500 mt-0.5">{successName}</p>
                  </div>
                </div>
              ) : (
                <form onSubmit={submit} className="space-y-3">
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <Label htmlFor="fac-first">First Name</Label>
                      <Input id="fac-first" value={firstName} onChange={(e) => setFirstName(e.target.value)} required />
                    </div>
                    <div>
                      <Label htmlFor="fac-last">Last Name</Label>
                      <Input id="fac-last" value={lastName} onChange={(e) => setLastName(e.target.value)} required />
                    </div>
                  </div>
                  <div>
                    <Label htmlFor="fac-emp">Employee ID</Label>
                    <Input id="fac-emp" value={employeeId} onChange={(e) => setEmployeeId(e.target.value)} placeholder="EMP-001" required />
                  </div>
                  <div>
                    <Label htmlFor="fac-email">Email</Label>
                    <Input id="fac-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
                  </div>
                  <div>
                    <Label htmlFor="fac-pass">Password</Label>
                    <Input id="fac-pass" type="password" value={password} onChange={(e) => setPassword(e.target.value)} required />
                  </div>
                  <div className="flex items-center gap-3 pt-1">
                    <Button type="submit" disabled={pending}>
                      {pending ? "Adding…" : "Add Faculty"}
                    </Button>
                    {error && <span className="text-sm text-red-600">{error}</span>}
                  </div>
                </form>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
