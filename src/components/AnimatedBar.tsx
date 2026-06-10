// src/components/AnimatedBar.tsx
"use client";
import { useEffect, useState } from "react";
import { clsx } from "clsx";

interface AnimatedBarProps {
  /** 0–100 */
  percent: number;
  colorClass?: string;
  height?: string;
  className?: string;
  /** Delay before animation starts (ms) */
  delay?: number;
  style?: React.CSSProperties;
}

export function AnimatedBar({
  percent,
  colorClass = "bg-brand-600",
  height = "h-2",
  className,
  delay = 0,
  style,
}: AnimatedBarProps) {
  const [width, setWidth] = useState(0);

  useEffect(() => {
    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const t = setTimeout(
      () => setWidth(percent),
      prefersReduced ? 0 : delay
    );
    return () => clearTimeout(t);
  }, [percent, delay]);

  return (
    <div className={clsx("w-full bg-slate-100 dark:bg-zinc-700 rounded-full overflow-hidden", height, className)} style={style}>
      <div
        className={clsx("h-full rounded-full transition-[width]", colorClass)}
        style={{
          width: `${width}%`,
          transitionDuration: "600ms",
          transitionTimingFunction: "cubic-bezier(0.16, 1, 0.3, 1)",
        }}
      />
    </div>
  );
}
