import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/session";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { ChangePasswordForm } from "./ChangePasswordForm";

export default async function ChangePasswordPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  return (
    <div className="max-w-lg space-y-6">
      <div>
        <Link
          href="/account/profile"
          className="text-sm text-slate-400 hover:text-slate-600 transition-colors"
        >
          ← Back to profile
        </Link>
        <h1 className="page-title mt-3">Change Password</h1>
        <p className="body-text mt-1">Update your login credentials.</p>
      </div>

      <Card>
        <CardHeader>
          <h2 className="text-sm font-semibold text-slate-700">New password</h2>
          <p className="text-xs text-slate-400 mt-0.5">Must be at least 8 characters.</p>
        </CardHeader>
        <CardBody>
          <ChangePasswordForm />
        </CardBody>
      </Card>
    </div>
  );
}
