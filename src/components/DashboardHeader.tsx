// src/components/DashboardHeader.tsx
import { ReactNode } from "react";

interface DashboardHeaderProps {
  firstName: string;
  subLine: string;
  actions?: ReactNode;
}

function getGreeting(): string {
  const hour = new Date().getHours();
  if (hour >= 5  && hour < 12) return "Good morning";
  if (hour >= 12 && hour < 17) return "Good afternoon";
  if (hour >= 17 && hour < 21) return "Good evening";
  return "Working late,";
}

export function DashboardHeader({ firstName, subLine, actions }: DashboardHeaderProps) {
  const greeting = getGreeting();
  return (
    <div className="flex items-start justify-between gap-4 flex-wrap animate-fade-up">
      <div>
        <h1 className="text-2xl font-bold text-navy-600 dark:text-slate-100 tracking-tight">
          {greeting}, {firstName}
        </h1>
        <p className="text-sm text-slate-400 mt-0.5">{subLine}</p>
      </div>
      {actions && <div className="flex items-center gap-2 shrink-0">{actions}</div>}
    </div>
  );
}
