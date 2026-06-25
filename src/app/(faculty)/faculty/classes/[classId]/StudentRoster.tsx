"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { clsx } from "clsx";
import { Badge } from "@/components/ui/Badge";
import { Input } from "@/components/ui/Input";
import { EmptyState } from "@/components/EmptyState";
import { RowActionsMenu } from "./RowActionsMenu";
import { StudentInfoModal } from "./StudentInfoModal";

type RiskLevel = "high_risk" | "at_risk" | "declining" | "no_activity";

const RISK_VARIANT: Record<RiskLevel, "danger" | "warning" | "default"> = {
  high_risk: "danger",
  at_risk: "warning",
  declining: "warning",
  no_activity: "default",
};

const RISK_LABEL: Record<RiskLevel, string> = {
  high_risk: "High Risk",
  at_risk: "At Risk",
  declining: "Declining",
  no_activity: "No Activity",
};

const AVATAR_COLORS = [
  "bg-violet-500",
  "bg-blue-500",
  "bg-emerald-500",
  "bg-amber-500",
  "bg-rose-500",
  "bg-cyan-500",
  "bg-pink-500",
  "bg-indigo-500",
];

function avatarColor(name: string): string {
  const hash = [...name].reduce((acc, c) => acc + c.charCodeAt(0), 0);
  return AVATAR_COLORS[hash % AVATAR_COLORS.length];
}

export interface RosterStudent {
  studentId: string;
  studentNumber: string;
  firstName: string;
  lastName: string;
  yearLevel: number | null;
  email: string;
  riskLevel: RiskLevel | null;
}

interface Props {
  students: RosterStudent[];
  classId: string;
}

export function StudentRoster({ students, classId }: Props) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [selectedStudent, setSelectedStudent] = useState<RosterStudent | null>(null);

  const filtered = query.trim()
    ? students.filter((s) => {
        const q = query.toLowerCase();
        return (
          s.studentNumber.toLowerCase().includes(q) ||
          s.firstName.toLowerCase().includes(q) ||
          s.lastName.toLowerCase().includes(q) ||
          s.email.toLowerCase().includes(q)
        );
      })
    : students;

  async function handleRemove(studentId: string) {
    setRemovingId(studentId);
    const res = await fetch(`/api/classes/${classId}/students/${studentId}`, {
      method: "DELETE",
    });
    setRemovingId(null);
    if (res.ok) router.refresh();
  }

  return (
    <div className="space-y-4">
      {students.length > 0 && (
        <Input
          type="search"
          placeholder="Search by name, ID, or email…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          leftIcon={
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
              <circle cx="11" cy="11" r="8" strokeWidth="1.8" />
              <line x1="21" y1="21" x2="16.65" y2="16.65" strokeWidth="1.8" strokeLinecap="round" />
            </svg>
          }
        />
      )}

      {filtered.length === 0 ? (
        <EmptyState
          icon={
            query ? (
              <svg className="w-7 h-7" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <circle cx="11" cy="11" r="8" strokeWidth={1.5} />
                <line x1="21" y1="21" x2="16.65" y2="16.65" strokeWidth={1.5} strokeLinecap="round" />
              </svg>
            ) : (
              <svg className="w-7 h-7" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5}
                  d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z"
                />
              </svg>
            )
          }
          title={query ? "No results" : "No students enrolled"}
          message={query ? `No students match "${query}".` : "Add students to get started."}
        />
      ) : (
        <div className="space-y-3">
          {filtered.map((s) => {
            const initials = ((s.firstName[0] ?? "") + (s.lastName[0] ?? "")).toUpperCase();
            const color = avatarColor(s.firstName + s.lastName);
            const isRemoving = removingId === s.studentId;
            const menuOpen = openMenuId === s.studentId;

            return (
              <div
                key={s.studentId}
                role="button"
                tabIndex={0}
                aria-label={`View details for ${s.firstName} ${s.lastName}`}
                onClick={() => setSelectedStudent(s)}
                onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setSelectedStudent(s); } }}
                className={clsx(
                  "relative flex w-full items-center gap-3 px-4 py-3.5 rounded-2xl",
                  "bg-white dark:bg-zinc-800",
                  "shadow-sm transition-all duration-200 ease-in-out cursor-pointer",
                  "hover:shadow-md hover:ring-1 hover:ring-brand-200 dark:hover:ring-brand-700/50",
                  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500",
                  isRemoving && "opacity-50 pointer-events-none",
                  menuOpen ? "z-[10]" : "z-[1]"
                )}
              >
                {/* Avatar */}
                <div
                  className={clsx(
                    "flex h-10 w-10 shrink-0 items-center justify-center rounded-full",
                    "text-white text-xs font-semibold select-none",
                    color
                  )}
                  aria-hidden="true"
                >
                  {initials}
                </div>

                {/* Name + meta */}
                <div className="flex min-w-0 flex-1 items-center gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-slate-900 dark:text-zinc-100">
                      {s.lastName}, {s.firstName}
                    </p>
                    <p className="truncate text-xs text-slate-400 dark:text-zinc-500 mt-0.5">
                      {s.studentNumber}
                      {s.yearLevel ? ` · Year ${s.yearLevel}` : ""}
                    </p>
                  </div>

                  <div className="shrink-0">
                    {s.riskLevel ? (
                      <Badge variant={RISK_VARIANT[s.riskLevel]}>
                        {RISK_LABEL[s.riskLevel]}
                      </Badge>
                    ) : (
                      <Badge variant="success">Good Standing</Badge>
                    )}
                  </div>
                </div>

                {/* 3-dot menu */}
                <div
                  className="relative z-10 shrink-0"
                  onClick={(e) => e.stopPropagation()}
                  onKeyDown={(e) => e.stopPropagation()}
                >
                  <RowActionsMenu
                    label={`Actions for ${s.firstName} ${s.lastName}`}
                    onOpenChange={(o) => setOpenMenuId(o ? s.studentId : null)}
                    items={[
                      {
                        label: "Remove from class",
                        onClick: () => handleRemove(s.studentId),
                        destructive: true,
                      },
                    ]}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
      {selectedStudent && (
        <StudentInfoModal
          student={selectedStudent}
          classId={classId}
          onClose={() => setSelectedStudent(null)}
        />
      )}
    </div>
  );
}
