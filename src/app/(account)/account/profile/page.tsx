import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/session";
import { Card, CardBody, CardHeader, CardFooter } from "@/components/ui/Card";

export default async function ProfilePage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const initials = [user.firstName?.[0], user.lastName?.[0]].filter(Boolean).join("").toUpperCase() || user.email[0].toUpperCase();
  const roleLabel = user.role === "FACULTY" ? "Faculty" : user.role === "ADMIN" ? "Admin" : "Student";

  return (
    <div className="max-w-2xl space-y-6">
      <h1 className="page-title">Account</h1>

      {/* Avatar block */}
      <Card>
        <CardBody>
          <div className="flex items-center gap-4">
            <div className="w-20 h-20 rounded-2xl bg-navy-600 text-white text-2xl font-semibold flex items-center justify-center select-none shrink-0">
              {initials}
            </div>
            <div>
              <p className="text-xl font-semibold text-slate-900">{user.firstName} {user.lastName}</p>
              <span className="text-[10px] font-semibold uppercase tracking-widest text-brand-600 bg-brand-50 rounded-full px-2.5 py-0.5 inline-block mt-1">
                {roleLabel} Portal
              </span>
            </div>
          </div>
        </CardBody>
      </Card>

      {/* Account information */}
      <Card>
        <CardHeader><h2 className="card-title">Account Information</h2></CardHeader>
        <CardBody className="space-y-4">
          {[
            { label: "Email", value: user.email },
            { label: "Role", value: roleLabel },
          ].map(({ label, value }) => (
            <div key={label}>
              <p className="caption-text mb-0.5">{label}</p>
              <p className="text-sm font-medium text-slate-800">{value}</p>
            </div>
          ))}
        </CardBody>
        <CardFooter>
          <Link href="/account/change-password" className="text-sm font-medium text-brand-600 hover:text-brand-700 transition-colors">
            Change Password →
          </Link>
        </CardFooter>
      </Card>
    </div>
  );
}
