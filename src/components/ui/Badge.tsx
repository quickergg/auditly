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
  default:   "bg-slate-100 text-slate-600",
  success:   "bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-200",
  warning:   "bg-amber-50 text-amber-700 ring-1 ring-inset ring-amber-200",
  danger:    "bg-red-50 text-red-700 ring-1 ring-inset ring-red-200",
  info:      "bg-navy-50 text-navy-600 ring-1 ring-inset ring-navy-100",
  gold:      "bg-gold-300/20 text-yellow-700 ring-1 ring-inset ring-gold-300",
  draft:     "bg-slate-100 text-slate-500",
  published: "bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-200",
  closed:    "bg-slate-200 text-slate-600",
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
