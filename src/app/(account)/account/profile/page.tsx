import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/session";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";

const ROLE_LABEL: Record<string, string> = {
  FACULTY: "Faculty",
  STUDENT: "Student",
  ADMIN: "Admin",
};

export default async function ProfilePage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const name = [user.firstName, user.lastName].filter(Boolean).join(" ") || "—";
  const role = ROLE_LABEL[user.role] ?? user.role;

  const homeHref =
    user.role === "FACULTY" ? "/faculty" :
    user.role === "STUDENT" ? "/student" :
    "/admin";

  return (
    <div className="max-w-lg space-y-6">
      <div>
        <Link
          href={homeHref}
          className="text-sm text-slate-400 hover:text-slate-600 transition-colors"
        >
          ← Back to dashboard
        </Link>
        <h1 className="page-title mt-3">Profile</h1>
        <p className="body-text mt-1">Your account information.</p>
      </div>

      <Card>
        <CardHeader>
          <div className="flex items-center gap-4">
            <span className="flex items-center justify-center w-14 h-14 rounded-full bg-indigo-600 text-white text-xl font-semibold select-none">
              {name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase() || "?"}
            </span>
            <div>
              <p className="text-base font-semibold text-slate-900">{name}</p>
              <p className="text-sm text-slate-400">{role}</p>
            </div>
          </div>
        </CardHeader>
        <CardBody>
          <dl className="space-y-4">
            <div className="flex items-center justify-between py-2 border-b border-slate-50">
              <dt className="text-xs font-medium text-slate-400 uppercase tracking-wide w-32 shrink-0">Email</dt>
              <dd className="text-sm text-slate-700 font-mono truncate">{user.email}</dd>
            </div>
            <div className="flex items-center justify-between py-2 border-b border-slate-50">
              <dt className="text-xs font-medium text-slate-400 uppercase tracking-wide w-32 shrink-0">Full Name</dt>
              <dd className="text-sm text-slate-700">{name}</dd>
            </div>
            <div className="flex items-center justify-between py-2">
              <dt className="text-xs font-medium text-slate-400 uppercase tracking-wide w-32 shrink-0">Role</dt>
              <dd className="text-sm text-slate-700">{role}</dd>
            </div>
          </dl>
        </CardBody>
      </Card>

      <div className="flex gap-3">
        <Link
          href="/account/change-password"
          className="inline-flex items-center gap-1.5 text-sm font-medium border border-slate-200 bg-white px-4 py-2 rounded-lg hover:bg-slate-50 text-slate-600 shadow-sm transition-colors"
        >
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8}
              d="M15 7a2 2 0 012 2m4 0a6 6 0 01-7.743 5.743L11 17H9v2H7v2H4a1 1 0 01-1-1v-2.586a1 1 0 01.293-.707l5.964-5.964A6 6 0 1121 9z" />
          </svg>
          Change Password
        </Link>
      </div>
    </div>
  );
}
