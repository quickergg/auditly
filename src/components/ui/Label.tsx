// src/components/ui/Label.tsx
import { LabelHTMLAttributes } from "react";
import { clsx } from "clsx";

type LabelProps = LabelHTMLAttributes<HTMLLabelElement> & {
  required?: boolean;
};

export function Label({ className, required, children, ...rest }: LabelProps) {
  return (
    <label
      className={clsx("block text-sm font-medium text-slate-700 dark:text-zinc-300 mb-1.5", className)}
      {...rest}
    >
      {children}
      {required && (
        <span className="text-brand-600 ml-0.5" aria-hidden="true">*</span>
      )}
    </label>
  );
}
