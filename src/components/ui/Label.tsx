import { LabelHTMLAttributes } from "react";
import { clsx } from "clsx";

export function Label({ className, ...rest }: LabelHTMLAttributes<HTMLLabelElement>) {
  return <label className={clsx("block text-sm font-medium text-slate-700 mb-1", className)} {...rest} />;
}
