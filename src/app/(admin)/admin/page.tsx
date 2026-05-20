import Link from "next/link";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/session";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";

export default async function AdminDashboard() {
  const user = await getCurrentUser();
  if (!user || user.role !== "ADMIN") redirect("/login");

  const [facultyCount, studentCount, classCount, examCount, attemptCount, activeYear] =
    await Promise.all([
      prisma.user.count({ where: { role: "FACULTY" } }),
      prisma.user.count({ where: { role: "STUDENT" } }),
      prisma.class.count(),
      prisma.exam.count(),
      prisma.examAttempt.count({ where: { status: "SUBMITTED" } }),
      prisma.academicYear.findFirst({ where: { isActive: true } }),
    ]);

  const recentExams = await prisma.exam.findMany({
    include: { class: { include: { faculty: true } } },
    orderBy: { createdAt: "desc" },
    take: 5,
  });

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold">Admin Dashboard</h1>
        {activeYear && (
          <p className="text-sm text-slate-500">Active year: {activeYear.label}</p>
        )}
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        <Card>
          <CardBody>
            <div className="text-xs text-slate-500">Faculty</div>
            <div className="text-2xl font-bold">{facultyCount}</div>
          </CardBody>
        </Card>
        <Card>
          <CardBody>
            <div className="text-xs text-slate-500">Students</div>
            <div className="text-2xl font-bold">{studentCount}</div>
          </CardBody>
        </Card>
        <Card>
          <CardBody>
            <div className="text-xs text-slate-500">Classes</div>
            <div className="text-2xl font-bold">{classCount}</div>
          </CardBody>
        </Card>
        <Card>
          <CardBody>
            <div className="text-xs text-slate-500">Exams</div>
            <div className="text-2xl font-bold">{examCount}</div>
          </CardBody>
        </Card>
        <Card>
          <CardBody>
            <div className="text-xs text-slate-500">Scored</div>
            <div className="text-2xl font-bold">{attemptCount}</div>
          </CardBody>
        </Card>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Card>
          <CardHeader>
            <h2 className="font-medium">Quick Links</h2>
          </CardHeader>
          <CardBody className="space-y-2 text-sm">
            <Link href="/admin/users" className="block text-blue-600 hover:underline">
              → Manage users (faculty &amp; students)
            </Link>
            <Link href="/admin/academic-years" className="block text-blue-600 hover:underline">
              → Manage academic years
            </Link>
          </CardBody>
        </Card>

        <Card>
          <CardHeader>
            <h2 className="font-medium">Recent Exams</h2>
          </CardHeader>
          <CardBody>
            {recentExams.length === 0 ? (
              <p className="text-sm text-slate-500">No exams yet.</p>
            ) : (
              <div className="space-y-2">
                {recentExams.map((e) => (
                  <div key={e.id} className="flex items-center justify-between text-sm">
                    <div>
                      <p className="font-medium truncate max-w-[200px]">{e.title}</p>
                      <p className="text-xs text-slate-400">
                        {e.class.code} · {e.class.faculty.lastName}
                      </p>
                    </div>
                    <span
                      className={`text-xs px-2 py-0.5 rounded-full ${
                        e.status === "PUBLISHED"
                          ? "bg-green-100 text-green-800"
                          : e.status === "CLOSED"
                          ? "bg-slate-100 text-slate-600"
                          : "bg-yellow-100 text-yellow-800"
                      }`}
                    >
                      {e.status}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
