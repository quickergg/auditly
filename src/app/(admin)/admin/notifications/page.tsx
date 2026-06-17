import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/session";
import { Card, CardBody } from "@/components/ui/Card";
import { EmptyState } from "@/components/EmptyState";

type NotificationPayload = {
  examTitle?: string;
  className?: string;
  userName?: string;
  entityType?: string;
  format?: string;
  downloadUrl?: string;
};

function notificationLabel(type: string, payload: NotificationPayload): string {
  if (type === "EXAM_SUBMITTED") return `Exam submitted: ${payload.examTitle ?? "exam"}${payload.className ? ` (${payload.className})` : ""}`;
  if (type === "RESULT_RELEASED") return `Result released: ${payload.examTitle ?? "exam"}`;
  if (type === "FEEDBACK_ADDED") return `Feedback added: ${payload.examTitle ?? "exam"}`;
  if (type === "USER_REGISTERED") return `New user registered${payload.userName ? `: ${payload.userName}` : ""}`;
  if (type === "SCHEDULED_REPORT_READY") {
    const entity = payload.entityType ?? "report";
    const fmt = payload.format ? ` (${payload.format.toUpperCase()})` : "";
    return `Scheduled ${entity} report ready${fmt}`;
  }
  return type;
}

export default async function AdminNotificationsPage() {
  const user = await getCurrentUser();
  if (!user || user.role !== "ADMIN") redirect("/login");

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
              const payload = JSON.parse(n.payload) as NotificationPayload;
              const title = notificationLabel(n.type, payload);
              const downloadUrl = n.type === "SCHEDULED_REPORT_READY" ? payload.downloadUrl : null;
              return (
                <div
                  key={n.id}
                  className={`flex items-start gap-3 px-5 py-4 hover:bg-slate-50 dark:hover:bg-zinc-700/50 transition-colors${!n.readAt ? " bg-brand-50/30 dark:bg-brand-900/10" : ""}`}
                >
                  <span
                    className={`mt-1.5 w-2 h-2 rounded-full shrink-0 flex-shrink-0${n.readAt ? " bg-slate-200" : " bg-brand-600"}`}
                    aria-label={n.readAt ? "Read" : "Unread"}
                  />
                  <div className="flex-1 min-w-0">
                    <p className={`text-sm${n.readAt ? " text-slate-600 dark:text-zinc-400 font-normal" : " text-slate-900 dark:text-zinc-100 font-medium"}`}>
                      {title}
                    </p>
                    {downloadUrl && (
                      <a
                        href={downloadUrl}
                        className="inline-flex items-center gap-1 mt-1 text-xs font-medium text-brand-600 hover:text-brand-800 dark:text-brand-400 dark:hover:text-brand-200 underline underline-offset-2"
                        download
                      >
                        <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
                          <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>
                        </svg>
                        Download report
                      </a>
                    )}
                  </div>
                  <span className="caption-text shrink-0 text-xs text-slate-400">
                    {new Date(n.createdAt).toLocaleDateString("en-PH", { month: "short", day: "numeric" })}
                  </span>
                </div>
              );
            })}
          </div>
        </Card>
      )}
    </div>
  );
}
