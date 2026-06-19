import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/session";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/EmptyState";
import { CreateAcademicYearModal } from "./CreateAcademicYearModal";
import { ActivateYearButton } from "./ActivateYearButton";

export default async function AcademicYearsPage() {
  const user = await getCurrentUser();
  if (!user || user.role !== "ADMIN") redirect("/login");

  const years = await prisma.academicYear.findMany({
    include: { _count: { select: { classes: true } } },
    orderBy: { startsOn: "desc" },
  });

  return (
    <div className="space-y-6 max-w-2xl">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="page-title">Academic Years</h1>
          <p className="body-text mt-1">
            The active year is the default context for new classes and dashboard statistics. Only one year can be active at a time — activating a new year deactivates the previous one.
          </p>
        </div>
        <div className="shrink-0 pt-1">
          <CreateAcademicYearModal />
        </div>
      </div>

      {years.length === 0 ? (
        <EmptyState
          icon={
            <svg className="w-7 h-7" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <rect x="3" y="4" width="18" height="18" rx="2" strokeWidth="1.5" />
              <line x1="16" y1="2" x2="16" y2="6" strokeWidth="1.5" strokeLinecap="round" />
              <line x1="8" y1="2" x2="8" y2="6" strokeWidth="1.5" strokeLinecap="round" />
              <line x1="3" y1="10" x2="21" y2="10" strokeWidth="1.5" />
            </svg>
          }
          title="No academic years yet"
          message="Create the first academic year to get started."
          action={<CreateAcademicYearModal />}
        />
      ) : (
        <Card>
          <div className="divide-y divide-slate-100">
            {years.map((year) => (
              <div
                key={year.id}
                className={[
                  "flex items-center justify-between px-5 py-4",
                  year.isActive ? "bg-brand-50/40 border-l-4 border-l-brand-300" : "",
                ].join(" ").trim()}
              >
                <div>
                  <p className="font-semibold text-slate-900 dark:text-zinc-100">{year.label}</p>
                  <p className="caption-text mt-0.5">
                    {new Date(year.startsOn).toLocaleDateString("en-PH", { year: "numeric", month: "short", day: "numeric" })}
                    {" – "}
                    {new Date(year.endsOn).toLocaleDateString("en-PH", { year: "numeric", month: "short", day: "numeric" })}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  {year.isActive ? (
                    <Badge variant="success" dot>Active</Badge>
                  ) : (
                    <ActivateYearButton yearId={year.id} />
                  )}
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}
