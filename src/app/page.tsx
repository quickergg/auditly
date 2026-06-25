import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/session";
import { LandingNavbar } from "@/components/landing/LandingNavbar";
import { LandingHero } from "@/components/landing/LandingHero";
import { LandingProblem } from "@/components/landing/LandingProblem";
import { LandingSolution } from "@/components/landing/LandingSolution";
import { LandingFeatures } from "@/components/landing/LandingFeatures";
import { LandingHowItWorks } from "@/components/landing/LandingHowItWorks";
import { LandingRoles } from "@/components/landing/LandingRoles";
import { LandingCTA } from "@/components/landing/LandingCTA";
import { LandingFooter } from "@/components/landing/LandingFooter";

export default async function Home() {
  const user = await getCurrentUser();
  if (user?.role === "FACULTY") redirect("/faculty");
  if (user?.role === "STUDENT") redirect("/student");
  if (user?.role === "ADMIN") redirect("/admin");

  return (
    <div className="min-h-screen bg-white text-slate-900">
      <LandingNavbar />
      <main>
        <LandingHero />
        <LandingProblem />
        <LandingSolution />
        <LandingFeatures />
        <LandingHowItWorks />
        <LandingRoles />
        <LandingCTA />
      </main>
      <LandingFooter />
    </div>
  );
}
