import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/session";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/Table";
import { Badge } from "@/components/ui/Badge";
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
    <div className="space-y-4">
      <h1 className="page-title">Academic Years</h1>
      <Card>
        <CardHeader className="flex items-center justify-between">
          <h2 className="font-medium">All years</h2>
          <CreateAcademicYearModal />
        </CardHeader>
        <CardBody>
          {years.length === 0 ? (
            <p className="text-sm text-slate-500">No academic years yet. Create one to get started.</p>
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
                    <TH>Actions</TH>
                  </TR>
                </THead>
                <TBody>
                  {years.map((y) => (
                    <TR key={y.id}>
                      <TD className="font-medium">{y.label}</TD>
                      <TD>{new Date(y.startsOn).toLocaleDateString()}</TD>
                      <TD>{new Date(y.endsOn).toLocaleDateString()}</TD>
                      <TD>{y._count.classes}</TD>
                      <TD>
                        {y.isActive ? (
                          <Badge variant="success">Active</Badge>
                        ) : (
                          <Badge variant="default">Inactive</Badge>
                        )}
                      </TD>
                      <TD>
                        {!y.isActive && <ActivateYearButton yearId={y.id} />}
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
