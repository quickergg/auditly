"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";

interface AutoJoinInviteProps {
  token: string;
}

export function AutoJoinInvite({ token }: AutoJoinInviteProps) {
  const router = useRouter();

  useEffect(() => {
    fetch(`/api/invite/${token}/join`, { method: "POST" })
      .then(() => router.replace("/student/classes"));
  }, []);

  return (
    <div className="flex flex-col items-center gap-3 py-8">
      <div className="w-6 h-6 border-2 border-brand-500 border-t-transparent rounded-full animate-spin" />
      <p className="text-sm text-slate-500 dark:text-zinc-400">Joining class…</p>
    </div>
  );
}
