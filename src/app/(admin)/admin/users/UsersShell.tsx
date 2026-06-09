"use client";
import { useState } from "react";
import { AddFacultyModal } from "./AddFacultyModal";
import { FacultyList, type FacultyRow } from "./FacultyList";
import { StudentList, type StudentRow } from "./StudentList";

type Tab = "Faculty" | "Students";

export function UsersShell({
  faculty,
  students,
}: {
  faculty: FacultyRow[];
  students: StudentRow[];
}) {
  const [activeTab, setActiveTab] = useState<Tab>("Faculty");

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between mb-6">
        <h1 className="page-title">User Management</h1>
        {activeTab === "Faculty" && <AddFacultyModal />}
      </div>

      <div className="flex gap-0 border-b border-slate-200 mb-6">
        {(["Faculty", "Students"] as const).map((tab) => (
          <button
            key={tab}
            onClick={() => setActiveTab(tab)}
            className={[
              "px-4 py-3 text-sm font-medium transition-colors border-b-2 -mb-px",
              activeTab === tab
                ? "border-brand-600 text-brand-700"
                : "border-transparent text-slate-500 hover:text-slate-800",
            ].join(" ")}
          >
            {tab}
          </button>
        ))}
      </div>

      {activeTab === "Faculty" && <FacultyList faculty={faculty} />}
      {activeTab === "Students" && <StudentList students={students} />}
    </div>
  );
}
