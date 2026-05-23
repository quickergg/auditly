import { HTMLAttributes } from "react";
import { clsx } from "clsx";

export function Skeleton({ className, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={clsx(
        "animate-pulse rounded-lg bg-slate-200",
        className
      )}
      {...rest}
    />
  );
}

export function SkeletonCard({ className }: { className?: string }) {
  return (
    <div className={clsx("rounded-xl bg-white shadow-card p-5 space-y-3", className)}>
      <Skeleton className="h-4 w-1/3" />
      <Skeleton className="h-8 w-1/2" />
      <Skeleton className="h-3 w-2/3" />
    </div>
  );
}

export function SkeletonRow() {
  return (
    <div className="flex items-center gap-3 py-3">
      <Skeleton className="h-4 w-24 shrink-0" />
      <Skeleton className="h-4 flex-1 max-w-xs" />
      <Skeleton className="h-5 w-16 rounded-full shrink-0" />
    </div>
  );
}
