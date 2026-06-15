import Link from "next/link";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/session";
import { Card, CardBody } from "@/components/ui/Card";
import { EmptyState } from "@/components/EmptyState";

function notificationLabel(type: string, payload: { examTitle?: string }): string {
  if (type === "RESULT_RELEASED") return `Result released: ${payload.examTitle ?? "exam"}`;
  if (type === "FEEDBACK_ADDED") return `Feedback added: ${payload.examTitle ?? "exam"}`;
  if (type === "RESULTS_PUBLISHED") return `Exam results are now available: ${payload.examTitle ?? "exam"}`;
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

  return (
    <div className="space-y-6 max-w-2xl">
      <div className="flex items-center justify-between">
        <h1 className="page-title">Notifications</h1>
      </div>

      {notifications.length === 0 ? (
        <Card>
          <CardBody>
            <EmptyState
              icon={<svg className="w-7 h-7" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" /></svg>}
              title="You're all caught up"
              message="No notifications to show."
            />
          </CardBody>
        </Card>
      ) : (
        <Card>
          <div className="divide-y divide-slate-100 dark:divide-zinc-700">
            {notifications.map((n) => {
              const payload = JSON.parse(n.payload) as {
                examTitle?: string;
                attemptId?: string;
              };
              const label = notificationLabel(n.type, payload);
              return (
                <div
                  key={n.id}
                  className={[
                    "flex items-start gap-3 px-5 py-4 hover:bg-slate-50 dark:hover:bg-zinc-700/50 transition-colors",
                    !n.readAt ? "bg-brand-50/30 dark:bg-brand-900/10" : ""
                  ].join(" ").trim()}
                >
                  <span
                    className={["mt-1.5 w-2 h-2 rounded-full shrink-0", n.readAt ? "bg-slate-200" : "bg-brand-600"].join(" ")}
                    aria-label={n.readAt ? "Read" : "Unread"}
                  />
                  <div className="flex-1 min-w-0">
                    <p className={["text-sm", n.readAt ? "text-slate-600 dark:text-zinc-400 font-normal" : "text-slate-900 dark:text-zinc-100 font-medium"].join(" ")}>
                      {label}
                    </p>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <span className="caption-text text-xs text-slate-400">
                      {new Date(n.createdAt).toLocaleDateString("en-PH", { month: "short", day: "numeric" })}
                    </span>
                    {payload.attemptId && (
                      <Link
                        href={`/student/exams/${payload.attemptId}`}
                        className="text-xs text-brand-600 hover:text-brand-800 font-medium hover:underline transition-colors"
                      >
                        View →
                      </Link>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
      )}
    </div>
  );
}
