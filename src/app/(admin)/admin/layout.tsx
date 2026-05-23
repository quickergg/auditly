import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/session";
import { PlatformShell } from "@/components/PlatformShell";
import { AdminNav } from "./AdminNav";
import { NotificationBell } from "@/components/NotificationBell";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (user.role !== "ADMIN") redirect("/");

  const name = [user.firstName, user.lastName].filter(Boolean).join(" ") || user.email;
  return (
    <PlatformShell
      name={name}
      role="Admin"
      nav={<AdminNav />}
      trailing={<NotificationBell userId={user.id} apiUrl="/api/admin/notifications" />}
    >
      {children}
    </PlatformShell>
  );
}
