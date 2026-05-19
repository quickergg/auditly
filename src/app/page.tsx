import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/session";

export default async function Home() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (user.role === "FACULTY") redirect("/faculty");
  if (user.role === "STUDENT") redirect("/student");
  if (user.role === "ADMIN") redirect("/admin");
  redirect("/login");
}
