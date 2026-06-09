// src/hooks/useSidebarSwipe.ts
"use client";
import { useEffect, RefObject } from "react";

const SWIPE_THRESHOLD = 60; // px

/**
 * Detects a left swipe gesture on `targetRef` and calls `onSwipeLeft`.
 * Used to close the mobile sidebar drawer.
 */
export function useSidebarSwipe(
  targetRef: RefObject<HTMLElement>,
  onSwipeLeft: () => void,
  enabled: boolean
): void {
  useEffect(() => {
    if (!enabled || !targetRef.current) return;

    const el = targetRef.current;
    let startX = 0;

    function handleTouchStart(e: TouchEvent) {
      startX = e.touches[0].clientX;
    }

    function handleTouchEnd(e: TouchEvent) {
      const endX = e.changedTouches[0].clientX;
      const deltaX = startX - endX;
      if (deltaX > SWIPE_THRESHOLD) {
        onSwipeLeft();
      }
    }

    el.addEventListener("touchstart", handleTouchStart, { passive: true });
    el.addEventListener("touchend", handleTouchEnd, { passive: true });

    return () => {
      el.removeEventListener("touchstart", handleTouchStart);
      el.removeEventListener("touchend", handleTouchEnd);
    };
  }, [enabled, targetRef, onSwipeLeft]);
}
