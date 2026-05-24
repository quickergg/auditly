"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";

export function RestoreButton({ classId }: { classId: string }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);

  async function restore() {
    setPending(true);
    await fetch(`/api/classes/${classId}/restore`, { method: "POST" });
    setPending(false);
    router.refresh();
  }

  return (
    <Button size="sm" variant="ghost" onClick={restore} disabled={pending}>
      {pending ? "Restoring…" : "Restore"}
    </Button>
  );
}
