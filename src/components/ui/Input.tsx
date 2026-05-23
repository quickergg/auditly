"use client";
import { InputHTMLAttributes, forwardRef } from "react";
import { clsx } from "clsx";

type InputProps = InputHTMLAttributes<HTMLInputElement> & {
  error?: boolean;
};

export const Input = forwardRef<HTMLInputElement, InputProps>(
  function Input({ className, error, ...rest }, ref) {
    return (
      <input
        ref={ref}
        className={clsx(
          "w-full rounded-lg border bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400",
          "transition-colors",
          "focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent",
          "disabled:bg-slate-50 disabled:text-slate-400 disabled:cursor-not-allowed",
          error
            ? "border-red-400 focus:ring-red-400"
            : "border-slate-200 hover:border-slate-300",
          className
        )}
        {...rest}
      />
    );
  }
);
