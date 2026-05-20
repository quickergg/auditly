import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/session";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/Table";

export default async function AcademicYearsPage() {
  const user = await getCurrentUser();
  if (!user || user.role !== "ADMIN") redirect("/login");

  const years = await prisma.academicYear.findMany({
    include: { _count: { select: { classes: true } } },
    orderBy: { startsOn: "desc" },
  });

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">Academic Years</h1>
      <Card>
        <CardHeader>
          <h2 className="font-medium">All years</h2>
        </CardHeader>
        <CardBody>
          {years.length === 0 ? (
            <p className="text-sm text-slate-500">No academic years yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <THead>
                  <TR>
                    <TH>Label</TH>
                    <TH>Starts</TH>
                    <TH>Ends</TH>
                    <TH>Classes</TH>
                    <TH>Status</TH>
                  </TR>
                </THead>
                <TBody>
                  {years.map((y) => (
                    <TR key={y.id}>
                      <TD>{y.label}</TD>
                      <TD>{new Date(y.startsOn).toLocaleDateString()}</TD>
                      <TD>{new Date(y.endsOn).toLocaleDateString()}</TD>
                      <TD>{y._count.classes}</TD>
                      <TD>
                        {y.isActive ? (
                          <span className="text-xs px-2 py-0.5 rounded-full bg-green-100 text-green-800 font-medium">
                            Active
                          </span>
                        ) : (
                          <span className="text-xs text-slate-400">Inactive</span>
                        )}
                      </TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            </div>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
