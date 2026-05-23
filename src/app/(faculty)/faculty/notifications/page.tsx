import { getCurrentUser } from "@/lib/session";
import { redirect } from "next/navigation";

export default async function FacultyNotificationsPage() {
  const user = await getCurrentUser();
  if (!user || user.role !== "FACULTY") redirect("/login");

  return (
    <div className="space-y-6">
      <div>
        <h1 className="page-title">Notifications</h1>
        <p className="body-text mt-1">System alerts and activity updates.</p>
      </div>

      <div className="rounded-xl bg-white shadow-card px-8 py-20 text-center">
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-slate-100">
          <svg
            className="h-6 w-6 text-slate-400"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={1.5}
              d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9"
            />
          </svg>
        </div>
        <p className="text-sm font-semibold text-slate-700 mb-1">No notifications</p>
        <p className="text-sm text-slate-400">
          You&apos;re all caught up. Faculty notifications will appear here.
        </p>
      </div>
    </div>
  );
}
