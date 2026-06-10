"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/Table";
import { Button } from "@/components/ui/Button";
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
        <p className="text-sm text-slate-500 dark:text-zinc-400">No faculty accounts.</p>
      ) : (
        <div className="overflow-x-auto">
          <Table density="compact">
            <THead>
              <TR>
                <TH>Name</TH>
                <TH>Employee ID</TH>
                <TH>Email</TH>
                <TH>Joined</TH>
                <TH></TH>
              </TR>
            </THead>
            <TBody>
              {faculty.map((f) => (
                <TR key={f.id} className="group">
                  <TD>
                    <span className="font-medium text-slate-800 dark:text-zinc-100">{f.lastName}, {f.firstName}</span>
                  </TD>
                  <TD>
                    <span className="tabular-nums text-slate-600 dark:text-zinc-300">{f.employeeId}</span>
                  </TD>
                  <TD>
                    <span className="text-slate-500 dark:text-zinc-400 text-sm">{f.email}</span>
                  </TD>
                  <TD>
                    <span className="text-slate-500 dark:text-zinc-400 text-sm">{f.joinedAt}</span>
                  </TD>
                  <TD>
                    <div className="flex items-center gap-2 justify-end">
                      <Button
                        size="xs"
                        variant="ghost"
                        className="opacity-0 group-hover:opacity-100 focus:opacity-100 transition-all"
                        onClick={() => setEditing(f)}
                        aria-label={`Edit ${f.lastName}, ${f.firstName}`}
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
    </>
  );
}
