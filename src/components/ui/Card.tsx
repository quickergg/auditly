// src/components/ui/Card.tsx
import { HTMLAttributes } from "react";
import { clsx } from "clsx";

type CardProps = HTMLAttributes<HTMLDivElement> & {
  hoverable?: boolean;
};

export function Card({ className, hoverable = false, ...rest }: CardProps) {
  return (
    <div
      className={clsx(
        "rounded-xl bg-white dark:bg-slate-900 shadow-card border border-slate-100 dark:border-slate-800",
        hoverable && [
          "cursor-pointer",
          "transition-all duration-[--duration-base]",
          "hover:shadow-card-hover hover:-translate-y-0.5",
        ],
        className
      )}
      {...rest}
    />
  );
}

export function CardHeader({ className, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={clsx(
        "px-5 py-4 border-b border-[--color-border-subtle]",
        "flex items-center justify-between gap-3",
        className
      )}
      {...rest}
    />
  );
}

export function CardBody({ className, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return <div className={clsx("p-5", className)} {...rest} />;
}

export function CardFooter({ className, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={clsx(
        "px-5 py-3 border-t border-[--color-border-subtle]",
        "bg-slate-50/60 dark:bg-slate-800/40 rounded-b-xl",
        className
      )}
      {...rest}
    />
  );
}
