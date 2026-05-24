"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/Table";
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
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search by name or student number…"
          className="w-full max-w-sm rounded-lg border border-slate-200 px-3 py-1.5 text-sm bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-indigo-400 transition-colors placeholder:text-slate-400"
        />
        {students.length === 0 ? (
          <p className="text-sm text-slate-500">No student accounts.</p>
        ) : filtered.length === 0 ? (
          <p className="text-sm text-slate-500">No students match &ldquo;{query}&rdquo;.</p>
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
                  <TH>Actions</TH>
                </TR>
              </THead>
              <TBody>
                {filtered.map((s) => (
                  <TR key={s.id} className="group">
                    <TD>{s.lastName}, {s.firstName}</TD>
                    <TD>{s.studentNumber}</TD>
                    <TD>{s.yearLevel}</TD>
                    <TD>{s.email}</TD>
                    <TD>{s.joinedAt}</TD>
                    <TD>
                      <button
                        type="button"
                        onClick={() => setEditing(s)}
                        className="opacity-0 group-hover:opacity-100 focus:opacity-100 transition-all flex items-center justify-center w-7 h-7 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100"
                        aria-label={`Edit ${s.lastName}, ${s.firstName}`}
                      >
                        <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8}
                            d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                        </svg>
                      </button>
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
