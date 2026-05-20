import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/session";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/Table";

export default async function UsersPage() {
  const user = await getCurrentUser();
  if (!user || user.role !== "ADMIN") redirect("/login");

  const [faculty, students] = await Promise.all([
    prisma.user.findMany({
      where: { role: "FACULTY" },
      include: { faculty: true },
      orderBy: { createdAt: "desc" },
    }),
    prisma.user.findMany({
      where: { role: "STUDENT" },
      include: { student: true },
      orderBy: { createdAt: "desc" },
    }),
  ]);

  return (
    <div className="space-y-6">
      <h1 className="text-xl font-semibold">Users</h1>

      <Card>
        <CardHeader>
          <h2 className="font-medium">Faculty ({faculty.length})</h2>
        </CardHeader>
        <CardBody>
          {faculty.length === 0 ? (
            <p className="text-sm text-slate-500">No faculty accounts.</p>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <THead>
                  <TR>
                    <TH>Name</TH>
                    <TH>Employee ID</TH>
                    <TH>Email</TH>
                    <TH>Joined</TH>
                  </TR>
                </THead>
                <TBody>
                  {faculty.map((u) => (
                    <TR key={u.id}>
                      <TD>
                        {u.faculty?.lastName}, {u.faculty?.firstName}
                      </TD>
                      <TD>{u.faculty?.employeeId}</TD>
                      <TD>{u.email}</TD>
                      <TD>{new Date(u.createdAt).toLocaleDateString()}</TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            </div>
          )}
        </CardBody>
      </Card>

      <Card>
        <CardHeader>
          <h2 className="font-medium">Students ({students.length})</h2>
        </CardHeader>
        <CardBody>
          {students.length === 0 ? (
            <p className="text-sm text-slate-500">No student accounts.</p>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <THead>
                  <TR>
                    <TH>Name</TH>
                    <TH>Student #</TH>
                    <TH>Year</TH>
                    <TH>Email</TH>
                    <TH>Joined</TH>
                  </TR>
                </THead>
                <TBody>
                  {students.map((u) => (
                    <TR key={u.id}>
                      <TD>
                        {u.student?.lastName}, {u.student?.firstName}
                      </TD>
                      <TD>{u.student?.studentNumber}</TD>
                      <TD>{u.student?.yearLevel}</TD>
                      <TD>{u.email}</TD>
                      <TD>{new Date(u.createdAt).toLocaleDateString()}</TD>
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
