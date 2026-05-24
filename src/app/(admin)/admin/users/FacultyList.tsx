"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/Table";
import { EditFacultyModal } from "./EditFacultyModal";

export type FacultyRow = {
  id: string;
  facultyId: string;
  firstName: string;
  lastName: string;
  employeeId: string;
  email: string;
  joinedAt: string;
};

export function FacultyList({ faculty }: { faculty: FacultyRow[] }) {
  const router = useRouter();
  const [editing, setEditing] = useState<FacultyRow | null>(null);

  return (
    <>
      {editing && (
        <EditFacultyModal
          userId={editing.id}
          firstName={editing.firstName}
          lastName={editing.lastName}
          employeeId={editing.employeeId}
          email={editing.email}
          onClose={() => setEditing(null)}
          onSaved={() => { setEditing(null); router.refresh(); }}
        />
      )}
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
                <TH>Actions</TH>
              </TR>
            </THead>
            <TBody>
              {faculty.map((f) => (
                <TR key={f.id} className="group">
                  <TD>{f.lastName}, {f.firstName}</TD>
                  <TD>{f.employeeId}</TD>
                  <TD>{f.email}</TD>
                  <TD>{f.joinedAt}</TD>
                  <TD>
                    <button
                      type="button"
                      onClick={() => setEditing(f)}
                      className="opacity-0 group-hover:opacity-100 focus:opacity-100 transition-all flex items-center justify-center w-7 h-7 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100"
                      aria-label={`Edit ${f.lastName}, ${f.firstName}`}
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
    </>
  );
}
