import Link from "next/link";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/session";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";

function notificationLabel(type: string, payload: { examTitle?: string }): string {
  if (type === "RESULT_RELEASED") return `Result released: ${payload.examTitle ?? "exam"}`;
  if (type === "FEEDBACK_ADDED") return `Feedback added: ${payload.examTitle ?? "exam"}`;
  return type;
}

export default async function NotificationsPage() {
  const user = await getCurrentUser();
  if (!user || user.role !== "STUDENT") redirect("/login");

  const notifications = await prisma.notification.findMany({
    where: { userId: user.id },
    orderBy: { createdAt: "desc" },
    take: 50,
  });

  const unreadCount = notifications.filter((n) => !n.readAt).length;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="page-title">Notifications</h1>
        <p className="body-text mt-1">
          {unreadCount > 0
            ? `You have ${unreadCount} unread notification${unreadCount !== 1 ? "s" : ""}.`
            : "You're all caught up."}
        </p>
      </div>

      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-700">Recent Activity</h2>
            {unreadCount > 0 && (
              <span className="text-xs font-medium text-indigo-600">{unreadCount} new</span>
            )}
          </div>
        </CardHeader>
        <CardBody>
          {notifications.length === 0 ? (
            <div className="text-center py-12">
              <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-slate-100">
                <svg className="h-6 w-6 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5}
                    d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" />
                </svg>
              </div>
              <p className="text-sm font-semibold text-slate-700 mb-1">No notifications yet</p>
              <p className="text-sm text-slate-400">
                You&apos;ll be notified here when your exam results are released.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-50">
              {notifications.map((n) => {
                const payload = JSON.parse(n.payload) as {
                  examTitle?: string;
                  attemptId?: string;
                };
                return (
                  <div
                    key={n.id}
                    className={`py-3.5 flex items-center justify-between gap-3 ${
                      !n.readAt ? "bg-indigo-50/30 -mx-5 px-5 rounded-lg" : ""
                    }`}
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      {!n.readAt ? (
                        <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-indigo-500 shrink-0" />
                      ) : (
                        <span className="mt-1.5 w-1.5 h-1.5 shrink-0" />
                      )}
                      <div className="min-w-0">
                        <p className={`text-sm ${!n.readAt ? "font-medium text-slate-900" : "text-slate-700"}`}>
                          {notificationLabel(n.type, payload)}
                        </p>
                        <p className="text-xs text-slate-400 mt-0.5">
                          {new Date(n.createdAt).toLocaleDateString("en-PH", {
                            year: "numeric",
                            month: "short",
                            day: "numeric",
                          })}
                        </p>
                      </div>
                    </div>
                    {payload.attemptId && (
                      <Link
                        href={`/student/exams/${payload.attemptId}`}
                        className="text-xs text-indigo-600 hover:text-indigo-800 font-medium hover:underline transition-colors shrink-0"
                      >
                        View →
                      </Link>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
