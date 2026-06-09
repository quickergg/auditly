// src/hooks/useCounter.ts
"use client";
import { useState, useEffect, useRef } from "react";

/**
 * Generates an array of intermediate values from `start` to `target`
 * using an ease-out curve. Exported for unit testing.
 */
export function getCounterSteps(start: number, target: number, steps: number): number[] {
  if (steps === 0) return [];
  if (steps === 1) return [target];
  return Array.from({ length: steps }, (_, i) => {
    if (i === 0) return start;
    if (i === steps - 1) return target;
    const t = i / (steps - 1);
    // ease-out: t^0.4 gives a fast start, gentle finish
    const eased = Math.pow(t, 0.4);
    return Math.round(start + (target - start) * eased);
  });
}

/**
 * Animates a number from 0 to `target` over `duration` ms.
 * Respects prefers-reduced-motion — returns target immediately if set.
 */
export function useCounter(target: number, duration = 800): number {
  const [value, setValue] = useState(0);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    // Respect reduced motion preference
    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (prefersReduced) {
      setValue(target);
      return;
    }

    const steps = 30;
    const interval = duration / steps;
    const counterSteps = getCounterSteps(0, target, steps);
    let stepIndex = 0;

    function tick() {
      if (stepIndex < counterSteps.length) {
        setValue(counterSteps[stepIndex]);
        stepIndex++;
        rafRef.current = window.setTimeout(tick, interval) as unknown as number;
      }
    }

    setValue(0);
    rafRef.current = window.setTimeout(tick, 50) as unknown as number; // brief delay after mount

    return () => {
      if (rafRef.current !== null) clearTimeout(rafRef.current);
    };
  }, [target, duration]);

  return value;
}
