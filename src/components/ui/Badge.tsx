import { HTMLAttributes } from "react";
import { clsx } from "clsx";

type BadgeVariant =
  | "default"
  | "success"
  | "warning"
  | "danger"
  | "info"
  | "purple"
  | "draft"
  | "published"
  | "closed";

const variants: Record<BadgeVariant, string> = {
  default:   "bg-slate-100 text-slate-600",
  success:   "bg-green-50 text-green-700 ring-1 ring-inset ring-green-200",
  warning:   "bg-amber-50 text-amber-700 ring-1 ring-inset ring-amber-200",
  danger:    "bg-red-50 text-red-700 ring-1 ring-inset ring-red-200",
  info:      "bg-sky-50 text-sky-700 ring-1 ring-inset ring-sky-200",
  purple:    "bg-indigo-50 text-indigo-700 ring-1 ring-inset ring-indigo-200",
  draft:     "bg-slate-100 text-slate-500",
  published: "bg-green-50 text-green-700 ring-1 ring-inset ring-green-200",
  closed:    "bg-slate-200 text-slate-600",
};

type Props = HTMLAttributes<HTMLSpanElement> & {
  variant?: BadgeVariant;
};

export function Badge({ className, variant = "default", ...rest }: Props) {
  return (
    <span
      className={clsx(
        "inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium",
        variants[variant],
        className
      )}
      {...rest}
    />
  );
}
