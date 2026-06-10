"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/Table";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { EditStudentModal } from "./EditStudentModal";

export type StudentRow = {
  id: string;
  studentId: string;
  firstName: string;
  lastName: string;
  studentNumber: string;
  yearLevel: number;
  email: string;
  joinedAt: string;
};

export function StudentList({ students }: { students: StudentRow[] }) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<StudentRow | null>(null);

  const filtered = students.filter((s) =>
    [s.lastName, s.firstName, s.studentNumber]
      .join(" ")
      .toLowerCase()
      .includes(query.toLowerCase())
  );

  return (
    <>
      {editing && (
        <EditStudentModal
          userId={editing.id}
          firstName={editing.firstName}
          lastName={editing.lastName}
          studentNumber={editing.studentNumber}
          yearLevel={editing.yearLevel}
          email={editing.email}
          onClose={() => setEditing(null)}
          onSaved={() => { setEditing(null); router.refresh(); }}
        />
      )}
      <div className="space-y-3">
        <div className="mb-3">
          <Input
            type="search"
            placeholder="Search by name or student #…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            leftIcon={
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <circle cx="11" cy="11" r="8" strokeWidth="1.8" />
                <line x1="21" y1="21" x2="16.65" y2="16.65" strokeWidth="1.8" strokeLinecap="round" />
              </svg>
            }
          />
        </div>
        {students.length === 0 ? (
          <p className="text-sm text-slate-500 dark:text-zinc-400">No student accounts.</p>
        ) : filtered.length === 0 ? (
          <p className="text-sm text-slate-500 dark:text-zinc-400">No students match &ldquo;{query}&rdquo;.</p>
        ) : (
          <div className="overflow-x-auto">
            <Table density="compact">
              <THead>
                <TR>
                  <TH>Name</TH>
                  <TH>Student #</TH>
                  <TH>Year</TH>
                  <TH>Email</TH>
                  <TH>Joined</TH>
                  <TH></TH>
                </TR>
              </THead>
              <TBody>
                {filtered.map((s) => (
                  <TR key={s.id} className="group">
                    <TD>
                      <span className="font-medium text-slate-800 dark:text-zinc-100">{s.lastName}, {s.firstName}</span>
                    </TD>
                    <TD>
                      <span className="tabular-nums text-slate-600 dark:text-zinc-300">{s.studentNumber}</span>
                    </TD>
                    <TD>
                      <span className="tabular-nums text-slate-600 dark:text-zinc-300">{s.yearLevel}</span>
                    </TD>
                    <TD>
                      <span className="text-slate-500 dark:text-zinc-400 text-sm">{s.email}</span>
                    </TD>
                    <TD>
                      <span className="text-slate-500 dark:text-zinc-400 text-sm">{s.joinedAt}</span>
                    </TD>
                    <TD>
                      <div className="flex items-center gap-2 justify-end">
                        <Button
                          size="xs"
                          variant="ghost"
                          className="opacity-0 group-hover:opacity-100 focus:opacity-100 transition-all"
                          onClick={() => setEditing(s)}
                          aria-label={`Edit ${s.lastName}, ${s.firstName}`}
                        >
                          Edit
                        </Button>
                      </div>
                    </TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          </div>
        )}
      </div>
    </>
  );
}
