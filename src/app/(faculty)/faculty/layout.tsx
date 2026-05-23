import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/session";
import { PlatformShell } from "@/components/PlatformShell";
import { FacultyNav } from "./FacultyNav";
import { NotificationBell } from "@/components/NotificationBell";

export default async function FacultyLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (user.role !== "FACULTY") redirect("/");

  const name = [user.firstName, user.lastName].filter(Boolean).join(" ") || user.email;
  return (
    <PlatformShell
      name={name}
      role="Faculty"
      nav={<FacultyNav />}
      trailing={<NotificationBell userId={user.id} apiUrl="/api/faculty/notifications" />}
    >
      {children}
    </PlatformShell>
  );
}
