import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/session";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { ChangePasswordForm } from "./ChangePasswordForm";

export default async function ChangePasswordPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  return (
    <div className="max-w-md">
      <nav className="flex items-center gap-2 text-sm mb-6">
        <Link href="/account/profile" className="text-slate-400 hover:text-slate-600 transition-colors">Account</Link>
        <span className="text-slate-300">/</span>
        <span className="text-slate-700 font-medium">Change Password</span>
      </nav>
      <Card>
        <CardHeader><h1 className="text-base font-semibold text-slate-900">Change Password</h1></CardHeader>
        <CardBody><ChangePasswordForm /></CardBody>
      </Card>
    </div>
  );
}
