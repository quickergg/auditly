// src/components/ui/Table.tsx
"use client";
import {
  HTMLAttributes,
  TableHTMLAttributes,
  ThHTMLAttributes,
  TdHTMLAttributes,
  createContext,
  useContext,
} from "react";
import { clsx } from "clsx";

type Density = "comfortable" | "compact";
const DensityContext = createContext<Density>("comfortable");

type TableProps = TableHTMLAttributes<HTMLTableElement> & {
  density?: Density;
};

export function Table({ className, density = "comfortable", ...rest }: TableProps) {
  return (
    <DensityContext.Provider value={density}>
      <div className="rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800">
        <table className={clsx("min-w-full divide-y divide-slate-200 dark:divide-slate-800", className)} {...rest} />
      </div>
    </DensityContext.Provider>
  );
}

export function THead({ className, ...rest }: HTMLAttributes<HTMLTableSectionElement>) {
  return <thead className={clsx("bg-slate-50 dark:bg-slate-900/50 border-b-2 border-slate-200 dark:border-slate-800", className)} {...rest} />;
}

export function TBody({ className, ...rest }: HTMLAttributes<HTMLTableSectionElement>) {
  return <tbody className={clsx("divide-y divide-slate-100 dark:divide-slate-800 bg-white dark:bg-slate-950", className)} {...rest} />;
}

export function TR({ className, ...rest }: HTMLAttributes<HTMLTableRowElement>) {
  return (
    <tr
      className={clsx(
        "group transition-colors duration-[--duration-fast]",
        "hover:bg-brand-50/40 dark:hover:bg-slate-800/50",
        className
      )}
      {...rest}
    />
  );
}

export function TH({ className, ...rest }: ThHTMLAttributes<HTMLTableCellElement>) {
  const density = useContext(DensityContext);
  return (
    <th
      className={clsx(
        "text-left text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wide",
        "first:pl-5 last:pr-5",
        density === "comfortable" ? "px-4 py-3" : "px-3 py-2",
        className
      )}
      {...rest}
    />
  );
}

export function TD({ className, ...rest }: TdHTMLAttributes<HTMLTableCellElement>) {
  const density = useContext(DensityContext);
  return (
    <td
      className={clsx(
        "text-sm text-slate-800 dark:text-slate-200",
        "first:pl-5 last:pr-5",
        "border-b border-[--color-border-subtle] last:border-b-0",
        density === "comfortable" ? "px-4 py-3" : "px-3 py-2",
        className
      )}
      {...rest}
    />
  );
}
