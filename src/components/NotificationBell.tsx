"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";

type NotifPayload = { examTitle?: string; attemptId?: string };
type Notif = {
  id: string;
  type: string;
  payload: NotifPayload;
  readAt: string | null;
  createdAt: string;
};

export function NotificationBell({
  userId,
  apiUrl = "/api/student/notifications",
}: {
  userId: string;
  apiUrl?: string;
}) {
  const [open, setOpen] = useState(false);
  const [notifs, setNotifs] = useState<Notif[]>([]);
  const [unread, setUnread] = useState(0);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    fetch(apiUrl)
      .then((r) => r.json())
      .then((d) => {
        setNotifs(d.notifications ?? []);
        setUnread(d.unreadCount ?? 0);
      })
      .catch(() => {});
  }, [userId, apiUrl]);

  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, []);

  async function markRead(id: string) {
    await fetch(`${apiUrl}/${id}`, { method: "PATCH" });
    setNotifs((prev) =>
      prev.map((n) => (n.id === id ? { ...n, readAt: new Date().toISOString() } : n))
    );
    setUnread((prev) => Math.max(0, prev - 1));
  }

  function label(n: Notif) {
    if (n.type === "RESULT_RELEASED") return `Result: ${n.payload.examTitle ?? "exam"}`;
    if (n.type === "FEEDBACK_ADDED") return `Feedback: ${n.payload.examTitle ?? "exam"}`;
    if (n.type === "RESULTS_PUBLISHED") return "Results Published";
    return "Notification";
  }

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen(!open)}
        className="relative flex items-center justify-center w-8 h-8 rounded-lg hover:bg-slate-100 dark:hover:bg-zinc-700 text-slate-500 dark:text-zinc-400 hover:text-slate-700 dark:hover:text-zinc-200 transition-colors"
        aria-label="Notifications"
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M18 8A6 6 0 006 8c0 7-3 9-3 9h18s-3-2-3-9" />
          <path d="M13.73 21a2 2 0 01-3.46 0" />
        </svg>
        {unread > 0 && (
          <span className="absolute top-0.5 right-0.5 flex items-center justify-center w-4 h-4 bg-brand-600 text-white text-[9px] font-bold rounded-full">
            {unread > 9 ? "9+" : unread}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 mt-2 w-80 bg-white dark:bg-zinc-800 rounded-xl shadow-dropdown border border-slate-100 dark:border-zinc-700 z-50 overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-100 dark:border-zinc-700 flex items-center justify-between">
            <span className="text-sm font-semibold text-slate-800 dark:text-zinc-100">Notifications</span>
            {unread > 0 && (
              <span className="text-xs text-brand-600 font-medium">{unread} new</span>
            )}
          </div>
          <div className="max-h-80 overflow-y-auto">
            {notifs.length === 0 ? (
              <p className="text-sm text-slate-400 text-center py-8">All caught up ✓</p>
            ) : (
              notifs.map((n) => (
                <div
                  key={n.id}
                  className={`px-4 py-3 border-b border-slate-50 dark:border-zinc-700 last:border-0 transition-colors ${
                    !n.readAt ? "bg-brand-50/50 dark:bg-brand-900/20" : "hover:bg-slate-50 dark:hover:bg-zinc-700"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex-1 min-w-0">
                      {!n.readAt && (
                        <span className="inline-block w-1.5 h-1.5 rounded-full bg-brand-500 mr-1.5 mb-0.5 align-middle" />
                      )}
                      <span className="text-sm text-slate-700 dark:text-zinc-300">{label(n)}</span>
                      <p className="text-xs text-slate-400 mt-0.5">
                        {new Date(n.createdAt).toLocaleDateString()}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {n.payload.attemptId && (
                        <Link
                          href={`/student/exams/${n.payload.attemptId}`}
                          className="text-xs text-brand-600 hover:underline font-medium"
                          onClick={() => { markRead(n.id); setOpen(false); }}
                        >
                          View
                        </Link>
                      )}
                      {!n.readAt && (
                        <button
                          onClick={() => markRead(n.id)}
                          className="text-xs text-slate-400 hover:text-slate-600 transition-colors"
                          title="Mark as read"
                        >
                          ✓
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
