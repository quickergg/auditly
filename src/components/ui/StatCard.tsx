// src/components/ui/StatCard.tsx
"use client";
import Link from "next/link";
import { ReactNode } from "react";
import { clsx } from "clsx";
import { useCounter } from "@/hooks/useCounter";

type IconColor = "brand" | "navy" | "success" | "warning" | "neutral";
type TrendDirection = "up" | "down" | "neutral";

interface StatCardProps {
  icon: ReactNode;
  /** Numeric string like "42" or "84%" — numeric part is animated, suffix preserved */
  metric: string;
  label: string;
  context: string;
  trend?: string;
  trendDirection?: TrendDirection;
  hero?: boolean;
  iconColor?: IconColor;
  className?: string;
  /** When provided the card becomes a navigation link */
  href?: string;
}

const iconColorMap: Record<IconColor, string> = {
  brand:   "bg-brand-100 text-brand-600",
  navy:    "bg-navy-100 text-navy-600 dark:bg-zinc-700 dark:text-zinc-200",
  success: "bg-emerald-50 text-emerald-600",
  warning: "bg-amber-50 text-amber-600",
  neutral: "bg-slate-100 text-slate-500 dark:bg-zinc-700 dark:text-zinc-400",
};

const trendMap: Record<TrendDirection, string> = {
  up:      "bg-emerald-50 text-emerald-700",
  down:    "bg-red-50 text-red-600",
  neutral: "bg-slate-100 text-slate-500 dark:bg-zinc-700 dark:text-zinc-400",
};

const trendPrefix: Record<TrendDirection, string> = {
  up: "↑", down: "↓", neutral: "→",
};

/** Splits "84%" into { num: 84, suffix: "%" }. Returns null if not parseable. */
function parseMetric(metric: string): { num: number; suffix: string } | null {
  const match = metric.match(/^(\d+(?:\.\d+)?)(.*)/);
  if (!match) return null;
  return { num: parseFloat(match[1]), suffix: match[2] ?? "" };
}

function AnimatedMetric({ metric, hero }: { metric: string; hero: boolean }) {
  const parsed = parseMetric(metric);
  const animated = useCounter(parsed?.num ?? 0, 800);

  if (!parsed) {
    return (
      <span className={clsx(hero ? "metric-hero text-white" : "metric-value")}>
        {metric}
      </span>
    );
  }

  const display = Number.isInteger(parsed.num)
    ? animated.toString()
    : animated.toFixed(1);

  return (
    <span className={clsx(hero ? "metric-hero text-white" : "metric-value", "animate-counter-in")}>
      {display}{parsed.suffix}
    </span>
  );
}

export function StatCard({
  icon,
  metric,
  label,
  context,
  trend,
  trendDirection = "neutral",
  hero = false,
  iconColor = "brand",
  className,
  href,
}: StatCardProps) {
  const isLink = Boolean(href);

  if (hero) {
    const card = (
      <div
        className={clsx(
          "rounded-3xl p-6 shadow-modal text-white relative overflow-hidden",
          "bg-gradient-to-br from-brand-600 to-brand-800",
          isLink && "transition-all duration-200 group-hover:scale-[1.015] group-hover:shadow-modal group-focus-visible:ring-2 group-focus-visible:ring-white/60 group-focus-visible:outline-none",
          className
        )}
      >
        <div className="flex items-start justify-between mb-4">
          <div className="w-10 h-10 rounded-xl bg-white/20 text-white flex items-center justify-center">
            {icon}
          </div>
          {trend && (
            <span className={clsx("rounded-full px-2 py-0.5 text-xs font-medium bg-white/20 text-white")}>
              {trendPrefix[trendDirection]} {trend}
            </span>
          )}
        </div>
        <AnimatedMetric metric={metric} hero />
        <p className="text-xs font-semibold uppercase tracking-wide text-white/70 mt-1">{label}</p>
        <p className="text-xs text-white/60 mt-1">{context}</p>
        {isLink && (
          <span className="absolute bottom-3 right-4 text-[10px] font-medium text-white/50 opacity-0 group-hover:opacity-100 transition-opacity duration-150 select-none">
            View →
          </span>
        )}
      </div>
    );

    if (isLink) {
      return (
        <Link href={href!} className="group block focus-visible:outline-none">
          {card}
        </Link>
      );
    }
    return card;
  }

  const card = (
    <div className={clsx(
      "rounded-xl bg-white dark:bg-zinc-800 shadow-card border border-slate-100 dark:border-zinc-700 p-5 relative overflow-hidden",
      isLink && "transition-all duration-200 group-hover:shadow-card-hover group-hover:scale-[1.015] group-focus-visible:ring-2 group-focus-visible:ring-brand-500 group-focus-visible:outline-none",
      className
    )}>
      <div className="flex items-start justify-between mb-3">
        <div className={clsx("w-10 h-10 rounded-xl flex items-center justify-center", iconColorMap[iconColor])}>
          {icon}
        </div>
        {trend && (
          <span className={clsx("rounded-full px-2 py-0.5 text-xs font-medium", trendMap[trendDirection])}>
            {trendPrefix[trendDirection]} {trend}
          </span>
        )}
      </div>
      <AnimatedMetric metric={metric} hero={false} />
      <p className="card-title mt-1">{label}</p>
      <p className="caption-text mt-1">{context}</p>
      {isLink && (
        <span className="absolute bottom-3 right-4 text-[10px] font-medium text-brand-500 dark:text-brand-400 opacity-0 group-hover:opacity-100 transition-opacity duration-150 select-none">
          View →
        </span>
      )}
    </div>
  );

  if (isLink) {
    return (
      <Link href={href!} className="group block focus-visible:outline-none">
        {card}
      </Link>
    );
  }
  return card;
}
