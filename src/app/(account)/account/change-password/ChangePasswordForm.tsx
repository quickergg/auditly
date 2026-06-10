"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { FormField } from "@/components/ui/FormField";

export function ChangePasswordForm() {
  const router = useRouter();
  const [form, setForm] = useState({ current: "", next: "", confirm: "" });
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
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

    setSaved(true);
    setForm({ current: "", next: "", confirm: "" });
    setTimeout(() => router.push("/account/profile"), 1500);
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {error && (
        <p className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-4 py-3">
          {error}
        </p>
      )}

      <FormField label="Current Password" htmlFor="current-password">
        <Input
          id="current-password"
          type="password"
          value={form.current}
          onChange={field("current")}
          required
          autoComplete="current-password"
          placeholder="Enter your current password"
        />
      </FormField>

      <FormField label="New Password" htmlFor="new-password">
        <Input
          id="new-password"
          type="password"
          value={form.next}
          onChange={field("next")}
          required
          autoComplete="new-password"
          placeholder="At least 8 characters"
          error={!!error && form.next.length > 0 && form.next.length < 8}
        />
      </FormField>

      <FormField label="Confirm New Password" htmlFor="confirm-password">
        <Input
          id="confirm-password"
          type="password"
          value={form.confirm}
          onChange={field("confirm")}
          required
          autoComplete="new-password"
          placeholder="Repeat new password"
          error={!!error && form.confirm.length > 0 && form.next !== form.confirm}
        />
      </FormField>

      <div className="pt-1 flex gap-3">
        <Link href="/account/profile" className="flex-1">
          <Button type="button" variant="secondary" className="w-full">Cancel</Button>
        </Link>
        <Button type="submit" disabled={pending} className="flex-1">
          {pending ? "Saving…" : "Save Password"}
        </Button>
      </div>

      {saved && (
        <p className="flex items-center gap-1.5 text-sm text-emerald-600">
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><polyline points="20 6 9 17 4 12" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
          Password updated successfully
        </p>
      )}
    </form>
  );
}
