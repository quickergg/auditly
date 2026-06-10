// src/components/ui/Skeleton.tsx
import { HTMLAttributes } from "react";
import { clsx } from "clsx";

export function Skeleton({ className, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={clsx("bg-slate-200 dark:bg-zinc-700 animate-pulse rounded", className)}
      {...rest}
    />
  );
}

export function StatCardSkeleton() {
  return (
    <div className="rounded-xl bg-white dark:bg-zinc-800 shadow-card border border-slate-100 dark:border-zinc-700 p-5">
      <div className="flex items-start justify-between mb-4">
        <Skeleton className="w-10 h-10 rounded-xl" />
        <Skeleton className="w-12 h-5 rounded-full" />
      </div>
      <Skeleton className="w-20 h-8 mb-2 rounded" />
      <Skeleton className="w-16 h-3 mb-1 rounded" />
      <Skeleton className="w-24 h-3 rounded" />
    </div>
  );
}

export function TableRowSkeleton({ cols = 5 }: { cols?: number }) {
  const widths = ["w-8", "w-24", "w-32", "w-16", "w-12"];
  return (
    <tr>
      {Array.from({ length: cols }).map((_, i) => (
        <td key={i} className="px-4 py-3">
          <Skeleton className={clsx("h-4 rounded", widths[i % widths.length])} />
        </td>
      ))}
    </tr>
  );
}

export function CardSkeleton() {
  return (
    <div className="rounded-xl bg-white dark:bg-zinc-800 shadow-card border border-slate-100 dark:border-zinc-700">
      <div className="px-5 py-4 border-b border-slate-100 dark:border-zinc-700">
        <Skeleton className="w-32 h-4 rounded" />
      </div>
      <div className="p-5 space-y-3">
        <Skeleton className="w-full h-4 rounded" />
        <Skeleton className="w-4/5 h-4 rounded" />
        <Skeleton className="w-3/5 h-4 rounded" />
      </div>
    </div>
  );
}
