import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/session";
import { AppShell } from "@/components/AppShell";
import { prisma } from "@/lib/db";

export default async function StudentLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  if (!user || user.role !== "STUDENT") redirect("/login");

  const unreadCount = await prisma.notification.count({
    where: { userId: user.id, readAt: null },
  }).catch(() => 0);

  return (
    <AppShell
      userName={`${user.firstName ?? ""} ${user.lastName ?? ""}`.trim() || user.email}
      userEmail={user.email}
      role={user.role}
      unreadCount={unreadCount}
    >
      {children}
    </AppShell>
  );
}
