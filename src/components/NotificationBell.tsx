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

export function NotificationBell({ userId }: { userId: string }) {
  const [open, setOpen] = useState(false);
  const [notifs, setNotifs] = useState<Notif[]>([]);
  const [unread, setUnread] = useState(0);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    fetch("/api/student/notifications")
      .then((r) => r.json())
      .then((d) => {
        setNotifs(d.notifications ?? []);
        setUnread(d.unreadCount ?? 0);
      })
      .catch(() => {});
  }, [userId]);

  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, []);

  async function markRead(id: string) {
    await fetch(`/api/student/notifications/${id}`, { method: "PATCH" });
    setNotifs((prev) =>
      prev.map((n) => (n.id === id ? { ...n, readAt: new Date().toISOString() } : n))
    );
    setUnread((prev) => Math.max(0, prev - 1));
  }

  function label(n: Notif) {
    if (n.type === "RESULT_RELEASED") return `Result released: ${n.payload.examTitle ?? "exam"}`;
    if (n.type === "FEEDBACK_ADDED") return `Feedback added: ${n.payload.examTitle ?? "exam"}`;
    return "Notification";
  }

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen(!open)}
        className="relative flex items-center justify-center w-9 h-9 rounded-full hover:bg-slate-100"
        aria-label="Notifications"
      >
        <svg className="w-5 h-5 text-slate-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={2}
            d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9"
          />
        </svg>
        {unread > 0 && (
          <span className="absolute top-1 right-1 flex items-center justify-center w-4 h-4 bg-red-500 text-white text-[10px] font-bold rounded-full">
            {unread > 9 ? "9+" : unread}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 mt-1 w-80 bg-white rounded-lg shadow-lg border border-slate-200 z-50 max-h-96 overflow-y-auto">
          <div className="px-4 py-2 border-b border-slate-100 flex items-center justify-between">
            <span className="text-sm font-medium">Notifications</span>
            {unread > 0 && <span className="text-xs text-slate-400">{unread} unread</span>}
          </div>
          {notifs.length === 0 ? (
            <p className="text-sm text-slate-400 text-center py-6">No notifications.</p>
          ) : (
            notifs.map((n) => (
              <div
                key={n.id}
                className={`px-4 py-3 border-b border-slate-50 last:border-0 ${!n.readAt ? "bg-blue-50" : ""}`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex-1 min-w-0">
                    <p className="text-sm text-slate-700 truncate">{label(n)}</p>
                    <p className="text-xs text-slate-400">
                      {new Date(n.createdAt).toLocaleDateString()}
                    </p>
                  </div>
                  <div className="flex gap-1 shrink-0">
                    {n.payload.attemptId && (
                      <Link
                        href={`/student/exams/${n.payload.attemptId}`}
                        className="text-xs text-blue-600 hover:underline"
                        onClick={() => {
                          markRead(n.id);
                          setOpen(false);
                        }}
                      >
                        View
                      </Link>
                    )}
                    {!n.readAt && (
                      <button
                        onClick={() => markRead(n.id)}
                        className="text-xs text-slate-400 hover:text-slate-600 ml-2"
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
      )}
    </div>
  );
}
