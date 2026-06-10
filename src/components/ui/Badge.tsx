// src/components/ui/Badge.tsx
import { HTMLAttributes } from "react";
import { clsx } from "clsx";

type BadgeVariant =
  | "default"
  | "success"
  | "warning"
  | "danger"
  | "info"
  | "gold"
  | "draft"
  | "published"
  | "closed";

const variants: Record<BadgeVariant, string> = {
  default:   "bg-slate-100 text-slate-600 dark:bg-zinc-700 dark:text-zinc-400",
  success:   "bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-200 dark:bg-emerald-900/30 dark:text-emerald-400 dark:ring-emerald-700",
  warning:   "bg-amber-50 text-amber-700 ring-1 ring-inset ring-amber-200 dark:bg-amber-900/30 dark:text-amber-400 dark:ring-amber-700",
  danger:    "bg-red-50 text-red-700 ring-1 ring-inset ring-red-200 dark:bg-red-900/30 dark:text-red-400 dark:ring-red-700",
  info:      "bg-navy-50 text-navy-600 ring-1 ring-inset ring-navy-100 dark:bg-zinc-700 dark:text-zinc-300 dark:ring-zinc-600",
  gold:      "bg-gold-300/20 text-yellow-700 ring-1 ring-inset ring-gold-300 dark:bg-yellow-900/30 dark:text-yellow-400 dark:ring-yellow-700",
  draft:     "bg-slate-100 text-slate-500 dark:bg-zinc-700 dark:text-zinc-400",
  published: "bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-200 dark:bg-emerald-900/30 dark:text-emerald-400 dark:ring-emerald-700",
  closed:    "bg-slate-200 text-slate-600 dark:bg-zinc-600 dark:text-zinc-300",
};

const dotColors: Record<BadgeVariant, string> = {
  default:   "bg-slate-400",
  success:   "bg-emerald-500",
  warning:   "bg-amber-500",
  danger:    "bg-red-500",
  info:      "bg-navy-500",
  gold:      "bg-yellow-500",
  draft:     "bg-slate-400",
  published: "bg-emerald-500",
  closed:    "bg-slate-400",
};

type Props = HTMLAttributes<HTMLSpanElement> & {
  variant?: BadgeVariant;
  dot?: boolean;
};

export function Badge({ className, variant = "default", dot = false, children, ...rest }: Props) {
  return (
    <span
      className={clsx(
        "inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium",
        "transition-colors duration-[--duration-fast]",
        variants[variant],
        className
      )}
      {...rest}
    >
      {dot && (
        <span
          className={clsx("w-1.5 h-1.5 rounded-full mr-1.5 shrink-0", dotColors[variant])}
          aria-hidden="true"
        />
      )}
      {children}
    </span>
  );
}
