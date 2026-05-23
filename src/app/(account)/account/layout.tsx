import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/session";
import { PlatformShell } from "@/components/PlatformShell";

const ROLE_LABEL: Record<string, string> = {
  FACULTY: "Faculty",
  STUDENT: "Student",
  ADMIN: "Admin",
};

export default async function AccountLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const name = [user.firstName, user.lastName].filter(Boolean).join(" ") || user.email;
  const role = ROLE_LABEL[user.role] ?? user.role;

  return (
    <PlatformShell name={name} role={role} nav={<span />}>
      {children}
    </PlatformShell>
  );
}
