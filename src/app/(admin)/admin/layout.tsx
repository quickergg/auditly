import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/session";
import { AppHeader } from "@/components/AppHeader";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (user.role !== "ADMIN") redirect("/");

  const name = [user.firstName, user.lastName].filter(Boolean).join(" ") || user.email;
  return (
    <div className="min-h-screen bg-slate-50">
      <AppHeader name={name} role="Admin" />
      <nav className="border-b border-slate-100 bg-white">
        <div className="max-w-5xl mx-auto px-6">
          <div className="flex gap-1 text-sm">
            <Link href="/admin" className="px-3 py-2 text-slate-600 hover:text-slate-900 hover:bg-slate-50 rounded-b">
              Dashboard
            </Link>
            <Link href="/admin/users" className="px-3 py-2 text-slate-600 hover:text-slate-900 hover:bg-slate-50 rounded-b">
              Users
            </Link>
            <Link href="/admin/academic-years" className="px-3 py-2 text-slate-600 hover:text-slate-900 hover:bg-slate-50 rounded-b">
              Academic Years
            </Link>
          </div>
        </div>
      </nav>
      <main className="max-w-5xl mx-auto px-6 py-6">{children}</main>
    </div>
  );
}
