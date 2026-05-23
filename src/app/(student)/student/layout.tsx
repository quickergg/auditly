import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/session";
import { PlatformShell } from "@/components/PlatformShell";
import { StudentNav } from "./StudentNav";
import { NotificationBell } from "@/components/NotificationBell";

export default async function StudentLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (user.role !== "STUDENT") redirect("/");

  const name = [user.firstName, user.lastName].filter(Boolean).join(" ") || user.email;
  return (
    <PlatformShell
      name={name}
      role="Student"
      nav={<StudentNav />}
      trailing={<NotificationBell userId={user.id} />}
    >
      {children}
    </PlatformShell>
  );
}
