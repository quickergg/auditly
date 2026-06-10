// src/components/ui/Input.tsx
"use client";
import { InputHTMLAttributes, ReactNode, forwardRef } from "react";
import { clsx } from "clsx";

type InputProps = InputHTMLAttributes<HTMLInputElement> & {
  error?: boolean;
  leftIcon?: ReactNode;
  rightIcon?: ReactNode;
};

export const Input = forwardRef<HTMLInputElement, InputProps>(
  function Input({ className, error, leftIcon, rightIcon, ...rest }, ref) {
    if (leftIcon || rightIcon) {
      return (
        <div className="relative">
          {leftIcon && (
            <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
              {leftIcon}
            </div>
          )}
          <input
            ref={ref}
            className={clsx(
              "w-full rounded-lg border bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400",
              "transition-colors duration-[--duration-base]",
              "focus:outline-none focus:ring-2 focus:ring-brand-100 dark:focus:ring-brand-900/30 focus:border-brand-400",
              "hover:border-slate-300 dark:hover:border-slate-600",
              "disabled:bg-slate-50 dark:disabled:bg-slate-800 disabled:text-slate-400 disabled:cursor-not-allowed",
              error ? "border-red-400 focus:ring-red-100 focus:border-red-400" : "border-slate-200 dark:border-slate-700",
              leftIcon  ? "pl-9 pr-3 py-2" : "px-3 py-2",
              rightIcon ? "pr-9" : "",
              className
            )}
            {...rest}
          />
          {rightIcon && (
            <div className="absolute inset-y-0 right-0 pr-3 flex items-center pointer-events-none text-slate-400">
              {rightIcon}
            </div>
          )}
        </div>
      );
    }

    return (
      <input
        ref={ref}
        className={clsx(
          "w-full rounded-lg border bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400",
          "transition-colors duration-[--duration-base]",
          "focus:outline-none focus:ring-2 focus:ring-brand-100 dark:focus:ring-brand-900/30 focus:border-brand-400",
          "hover:border-slate-300 dark:hover:border-slate-600",
          "disabled:bg-slate-50 dark:disabled:bg-slate-800 disabled:text-slate-400 disabled:cursor-not-allowed",
          error ? "border-red-400 focus:ring-red-100 focus:border-red-400" : "border-slate-200 dark:border-slate-700",
          className
        )}
        {...rest}
      />
    );
  }
);
