"use client";
import { useRouter } from "next/navigation";

interface Props {
  years: { label: string; isActive: boolean }[];
  selected: string;
}

export function YearSwitcher({ years, selected }: Props) {
  const router = useRouter();
  return (
    <select
      value={selected}
      onChange={(e) => router.push(`/admin?ay=${encodeURIComponent(e.target.value)}`)}
      className="text-sm border border-slate-200 dark:border-zinc-700 rounded-lg px-3 py-1.5 bg-white dark:bg-zinc-800 text-slate-700 dark:text-zinc-200 focus:outline-none focus:ring-2 focus:ring-brand-500 cursor-pointer transition-colors shrink-0"
      aria-label="Filter dashboard by academic year"
    >
      <option value="all">All Years</option>
      {years.map((yr) => (
        <option key={yr.label} value={yr.label}>
          {yr.label}{yr.isActive ? " · Active" : ""}
        </option>
      ))}
    </select>
  );
}
