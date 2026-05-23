"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";

export function ChangePasswordForm() {
  const router = useRouter();
  const [form, setForm] = useState({ current: "", next: "", confirm: "" });
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  const [pending, setPending] = useState(false);

  function field(key: keyof typeof form) {
    return (e: React.ChangeEvent<HTMLInputElement>) => {
      setForm((f) => ({ ...f, [key]: e.target.value }));
      setError(null);
    };
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (form.next.length < 8) {
      setError("New password must be at least 8 characters.");
      return;
    }
    if (form.next !== form.confirm) {
      setError("New passwords do not match.");
      return;
    }

    setPending(true);
    const res = await fetch("/api/account/change-password", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ currentPassword: form.current, newPassword: form.next }),
    });
    setPending(false);

    if (!res.ok) {
      const d = await res.json().catch(() => ({}));
      setError(d.error ?? "Something went wrong. Please try again.");
      return;
    }

    setSuccess(true);
    setForm({ current: "", next: "", confirm: "" });
    setTimeout(() => router.push("/account/profile"), 1500);
  }

  if (success) {
    return (
      <div className="flex items-center gap-3 rounded-xl bg-green-50 border border-green-200 px-5 py-4">
        <svg className="w-5 h-5 text-green-500 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
        </svg>
        <p className="text-sm font-medium text-green-800">Password updated. Redirecting…</p>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {error && (
        <p className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-4 py-3">
          {error}
        </p>
      )}

      <div className="space-y-1">
        <label className="text-xs font-medium text-slate-500 uppercase tracking-wide">
          Current Password
        </label>
        <Input
          type="password"
          value={form.current}
          onChange={field("current")}
          required
          autoComplete="current-password"
          placeholder="Enter your current password"
        />
      </div>

      <div className="space-y-1">
        <label className="text-xs font-medium text-slate-500 uppercase tracking-wide">
          New Password
        </label>
        <Input
          type="password"
          value={form.next}
          onChange={field("next")}
          required
          autoComplete="new-password"
          placeholder="At least 8 characters"
          error={!!error && form.next.length > 0 && form.next.length < 8}
        />
      </div>

      <div className="space-y-1">
        <label className="text-xs font-medium text-slate-500 uppercase tracking-wide">
          Confirm New Password
        </label>
        <Input
          type="password"
          value={form.confirm}
          onChange={field("confirm")}
          required
          autoComplete="new-password"
          placeholder="Repeat new password"
          error={!!error && form.confirm.length > 0 && form.next !== form.confirm}
        />
      </div>

      <div className="pt-1 flex gap-3">
        <Button type="submit" disabled={pending}>
          {pending ? "Updating…" : "Update Password"}
        </Button>
        <Button
          type="button"
          variant="secondary"
          onClick={() => router.push("/account/profile")}
        >
          Cancel
        </Button>
      </div>
    </form>
  );
}
