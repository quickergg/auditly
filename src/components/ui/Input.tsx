"use client";
import { InputHTMLAttributes, forwardRef } from "react";
import { clsx } from "clsx";

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(
  function Input({ className, ...rest }, ref) {
    return (
      <input
        ref={ref}
        className={clsx(
          "w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm",
          "focus:outline-none focus:ring-2 focus:ring-slate-900 focus:border-transparent",
          className
        )}
        {...rest}
      />
    );
  }
);
