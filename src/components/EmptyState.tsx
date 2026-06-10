// src/components/EmptyState.tsx
import { ReactNode } from "react";

interface EmptyStateProps {
  icon: ReactNode;
  title: string;
  message: string;
  action?: ReactNode;
}

export function EmptyState({ icon, title, message, action }: EmptyStateProps) {
  return (
    <div className="py-16 flex flex-col items-center justify-center text-center">
      <div className="w-14 h-14 rounded-2xl bg-slate-100 dark:bg-zinc-700 flex items-center justify-center mb-4 text-slate-400 dark:text-zinc-500">
        {icon}
      </div>
      <p className="text-sm font-semibold text-slate-700 dark:text-zinc-300 mb-1">{title}</p>
      <p className="text-sm text-slate-400 dark:text-zinc-500 max-w-[280px] leading-relaxed mb-4">{message}</p>
      {action && <div>{action}</div>}
    </div>
  );
}
