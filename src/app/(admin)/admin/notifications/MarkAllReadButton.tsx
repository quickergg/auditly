"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";

export function MarkAllReadButton({ unreadCount }: { unreadCount: number }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [done, setDone] = useState(false);

  if (unreadCount === 0 || done) return null;

  async function markAll() {
    await fetch("/api/admin/notifications", { method: "PATCH" });
    setDone(true);
    start(() => router.refresh());
  }

  return (
    <button
      onClick={markAll}
      disabled={pending}
      className="text-sm text-brand-600 hover:text-brand-800 font-medium disabled:opacity-50 transition-colors"
    >
      Mark all as read
    </button>
  );
}
