import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/session";
import { Card, CardBody } from "@/components/ui/Card";
import { ChangePasswordForm } from "./ChangePasswordForm";

export default async function ChangePasswordPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  return (
    <div className="max-w-md space-y-6">
      {/* Page header */}
      <div>
        <nav className="flex items-center gap-2 text-sm mb-4">
          <Link href="/account/profile" className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 transition-colors">Account</Link>
          <span className="text-slate-300 dark:text-slate-600">/</span>
          <span className="text-slate-700 dark:text-slate-300 font-medium">Change Password</span>
        </nav>
        <h1 className="page-title">Change Password</h1>
        <p className="body-text mt-1">Update your account password</p>
      </div>

      <Card>
        <CardBody><ChangePasswordForm /></CardBody>
      </Card>
    </div>
  );
}
