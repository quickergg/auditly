import { LabelHTMLAttributes } from "react";
import { clsx } from "clsx";

type LabelProps = LabelHTMLAttributes<HTMLLabelElement> & {
  required?: boolean;
};

export function Label({ className, required, children, ...rest }: LabelProps) {
  return (
    <label
      className={clsx("block text-sm font-medium text-slate-700 mb-1.5", className)}
      {...rest}
    >
      {children}
      {required && <span className="text-red-500 ml-0.5">*</span>}
    </label>
  );
}
