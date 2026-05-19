import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/session";
import { AppHeader } from "@/components/AppHeader";

export default async function FacultyLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (user.role !== "FACULTY") redirect("/");

  const name = [user.firstName, user.lastName].filter(Boolean).join(" ") || user.email;
  return (
    <div className="min-h-screen">
      <AppHeader name={name} role="Faculty" />
      <main className="max-w-6xl mx-auto px-6 py-6">{children}</main>
    </div>
  );
}
