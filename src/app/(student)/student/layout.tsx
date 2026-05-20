import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/session";
import { NotificationBell } from "@/components/NotificationBell";

export default async function StudentLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (user.role !== "STUDENT") redirect("/");

  const name = [user.firstName, user.lastName].filter(Boolean).join(" ") || user.email;
  return (
    <div className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="max-w-4xl mx-auto px-4 py-3 flex items-center justify-between">
          <div className="font-semibold">AUDITLY</div>
          <div className="flex items-center gap-2">
            <span className="text-sm text-slate-600 hidden sm:block">{name} (Student)</span>
            <NotificationBell userId={user.id} />
            <form action="/api/auth/logout" method="POST">
              <button
                type="submit"
                className="text-sm text-slate-500 hover:text-slate-800 border border-slate-200 px-3 py-1.5 rounded"
              >
                Sign out
              </button>
            </form>
          </div>
        </div>
      </header>
      <nav className="border-b border-slate-100 bg-white">
        <div className="max-w-4xl mx-auto px-4">
          <div className="flex gap-1 text-sm">
            <Link href="/student" className="px-3 py-2 text-slate-600 hover:text-slate-900 hover:bg-slate-50 rounded-b">
              Dashboard
            </Link>
            <Link href="/student/exams" className="px-3 py-2 text-slate-600 hover:text-slate-900 hover:bg-slate-50 rounded-b">
              Exam History
            </Link>
            <Link href="/student/notifications" className="px-3 py-2 text-slate-600 hover:text-slate-900 hover:bg-slate-50 rounded-b">
              Notifications
            </Link>
          </div>
        </div>
      </nav>
      <main className="max-w-4xl mx-auto px-4 py-6">{children}</main>
    </div>
  );
}
