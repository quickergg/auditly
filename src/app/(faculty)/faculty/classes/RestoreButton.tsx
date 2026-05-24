"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";

export function RestoreButton({ classId }: { classId: string }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function restore() {
    setPending(true);
    setError(null);
    try {
      const res = await fetch(`/api/classes/${classId}/restore`, { method: "POST" });
      if (!res.ok) throw new Error("Failed to restore class");
      router.refresh();
    } catch {
      setError("Restore failed. Try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <Button size="sm" variant="ghost" onClick={restore} disabled={pending}>
        {pending ? "Restoring…" : "Restore"}
      </Button>
      {error && <p className="text-xs text-red-500">{error}</p>}
    </div>
  );
}
