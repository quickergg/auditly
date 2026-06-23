"use client";
import { useEffect, useState } from "react";

interface InviteStudentsModalProps {
  classId: string;
  className: string;
}

type InviteState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "active"; token: string };

export function InviteStudentsModal({ classId, className }: InviteStudentsModalProps) {
  const [open, setOpen] = useState(false);
  const [invite, setInvite] = useState<InviteState>({ status: "idle" });
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [open]);

  async function fetchInvite() {
    setInvite({ status: "loading" });
    try {
      const res = await fetch(`/api/classes/${classId}/invite`, { method: "POST" });
      if (!res.ok) throw new Error();
      const data = await res.json();
      setInvite({ status: "active", token: data.token });
    } catch {
      setInvite({ status: "error", message: "Failed to load invite link." });
    }
  }

  async function regenerate() {
    setInvite({ status: "loading" });
    try {
      const res = await fetch(`/api/classes/${classId}/invite/regenerate`, {
        method: "POST",
      });
      if (!res.ok) throw new Error();
      const data = await res.json();
      setInvite({ status: "active", token: data.token });
    } catch {
      setInvite({ status: "error", message: "Failed to regenerate invite link." });
    }
  }

  async function copy(inviteUrl: string) {
    await navigator.clipboard.writeText(inviteUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  function handleOpen() {
    setOpen(true);
    setCopied(false);
    fetchInvite();
  }

  return (
    <>
      <button
        type="button"
        onClick={handleOpen}
        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-zinc-600 px-3 py-1.5 text-sm font-semibold text-slate-700 dark:text-zinc-200 hover:bg-slate-50 dark:hover:bg-zinc-700 transition-colors"
      >
        <svg
          className="w-3.5 h-3.5"
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={2}
            d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1"
          />
        </svg>
        Invite Students
      </button>

      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 backdrop-blur-[1px] px-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setOpen(false);
          }}
        >
          <div className="w-full max-w-xl bg-white dark:bg-zinc-800 rounded-2xl shadow-card-hover ring-1 ring-black/5 dark:ring-zinc-700 animate-in">
            {/* Header */}
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 dark:border-zinc-700">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-zinc-100">
                Invite Students
              </h2>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="flex items-center justify-center w-7 h-7 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 dark:hover:bg-zinc-700 transition-colors"
                aria-label="Close"
              >
                <svg
                  className="w-4 h-4"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M6 18L18 6M6 6l12 12"
                  />
                </svg>
              </button>
            </div>

            {/* Body */}
            <div className="px-5 py-5">
              {invite.status === "loading" && (
                <div className="flex items-center justify-center py-8">
                  <div className="w-5 h-5 border-2 border-brand-500 border-t-transparent rounded-full animate-spin" />
                </div>
              )}

              {invite.status === "error" && (
                <div className="space-y-3">
                  <p className="text-sm text-red-600 dark:text-red-400">
                    {invite.message}
                  </p>
                  <button
                    type="button"
                    onClick={fetchInvite}
                    className="text-sm font-medium text-brand-600 hover:text-brand-700 dark:text-brand-400"
                  >
                    Try again
                  </button>
                </div>
              )}

              {invite.status === "active" && (() => {
                const inviteUrl = `${window.location.origin}/join/class/${invite.token}`;
                return (
                  <div className="space-y-4">
                    <p className="text-sm text-slate-500 dark:text-zinc-400">
                      Anyone with this link can create a student account and join{" "}
                      <span className="font-medium text-slate-900 dark:text-zinc-100">
                        {className}
                      </span>
                      .
                    </p>

                    {/* URL + Copy — stacks on mobile */}
                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="text"
                        readOnly
                        value={inviteUrl}
                        onClick={(e) => (e.target as HTMLInputElement).select()}
                        className="flex-1 min-w-0 rounded-lg border border-slate-200 dark:border-zinc-600 bg-slate-50 dark:bg-zinc-700/50 px-3 py-2 text-sm text-slate-700 dark:text-zinc-200 font-mono"
                      />
                      <button
                        type="button"
                        onClick={() => copy(inviteUrl)}
                        className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700 active:bg-brand-800 transition-colors shrink-0"
                      >
                        {copied ? (
                          <>
                            <svg
                              className="w-3.5 h-3.5"
                              fill="none"
                              viewBox="0 0 24 24"
                              stroke="currentColor"
                            >
                              <path
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                strokeWidth={2}
                                d="M5 13l4 4L19 7"
                              />
                            </svg>
                            Copied!
                          </>
                        ) : (
                          "Copy"
                        )}
                      </button>
                    </div>

                    {/* Regenerate */}
                    <div>
                      <button
                        type="button"
                        onClick={regenerate}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-zinc-600 px-3 py-1.5 text-sm font-medium text-slate-600 dark:text-zinc-300 hover:bg-slate-50 dark:hover:bg-zinc-700 transition-colors"
                      >
                        Regenerate invite
                      </button>
                    </div>
                  </div>
                );
              })()}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
