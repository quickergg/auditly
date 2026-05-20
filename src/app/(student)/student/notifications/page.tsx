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

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">Notifications</h1>
      <Card>
        <CardHeader>
          <h2 className="font-medium">Recent</h2>
        </CardHeader>
        <CardBody>
          {notifications.length === 0 ? (
            <p className="text-sm text-slate-500 py-4 text-center">No notifications yet.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {notifications.map((n) => {
                const payload = JSON.parse(n.payload) as {
                  examTitle?: string;
                  attemptId?: string;
                };
                return (
                  <div
                    key={n.id}
                    className={`py-3 flex items-center justify-between gap-3 ${
                      !n.readAt ? "font-medium" : ""
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      {!n.readAt && (
                        <span className="w-2 h-2 rounded-full bg-blue-500 shrink-0" />
                      )}
                      <div className="min-w-0">
                        <p className="text-sm truncate">
                          {notificationLabel(n.type, payload)}
                        </p>
                        <p className="text-xs text-slate-400">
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
                        className="text-xs text-blue-600 hover:underline shrink-0"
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
