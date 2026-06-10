// src/components/AppShell.tsx
"use client";
import { ReactNode, useState, useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { clsx } from "clsx";
import { Sidebar } from "./Sidebar";
import { useFocusTrap } from "@/hooks/useFocusTrap";
import { useSidebarSwipe } from "@/hooks/useSidebarSwipe";
import { getNavForRole, NavRole } from "@/lib/nav-config";

interface AppShellProps {
  /** Display name for the logged-in user */
  userName: string;
  userEmail: string;
  /** "FACULTY" | "ADMIN" | "STUDENT" */
  role: string;
  /** Unread notification count — passed to nav badge */
  unreadCount?: number;
  /** Use max-w-7xl for analytics-heavy pages */
  wide?: boolean;
  children: ReactNode;
}

export function AppShell({
  userName,
  userEmail,
  role,
  unreadCount = 0,
  wide = false,
  children,
}: AppShellProps) {
  const pathname           = usePathname();
  const [drawerOpen, setDrawerOpen]   = useState(false);
  const [collapsed, setCollapsed]     = useState(false);
  const [userOverride, setUserOverride] = useState<boolean | null>(null);
  const drawerRef = useRef<HTMLDivElement>(null);

  const COLLAPSED_KEY = "auditly-sidebar-collapsed";

  // Focus trap for mobile drawer
  useFocusTrap(drawerRef, drawerOpen);

  // Swipe to close mobile drawer
  useSidebarSwipe(drawerRef, () => setDrawerOpen(false), drawerOpen);

  // Close drawer on route change
  useEffect(() => {
    setDrawerOpen(false);
  }, [pathname]);

  // Read user's manual preference from localStorage
  useEffect(() => {
    const stored = localStorage.getItem(COLLAPSED_KEY);
    if (stored !== null) {
      setUserOverride(stored === "true");
    }
  }, []);

  // Auto-collapse at tablet width; respect user override at desktop
  useEffect(() => {
    function handleResize() {
      const w = window.innerWidth;
      if (w >= 1024) {
        // Desktop: respect user override if set, otherwise default to expanded
        setCollapsed(userOverride !== null ? userOverride : false);
      } else if (w >= 768) {
        // Tablet: always icon-only
        setCollapsed(true);
      }
      // mobile: handled by drawer
    }
    handleResize();
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, [userOverride]);

  // Close drawer on Escape
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setDrawerOpen(false);
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, []);

  const navRole = (role.toLowerCase() as NavRole) in { faculty: 1, admin: 1, student: 1 }
    ? (role.toLowerCase() as NavRole)
    : "faculty";
  const navGroups = getNavForRole(navRole);

  function toggleCollapsed() {
    const next = !collapsed;
    setCollapsed(next);
    setUserOverride(next);
    localStorage.setItem(COLLAPSED_KEY, String(next));
  }

  const sidebarProps = { navGroups, userName, userEmail, role, unreadCount, collapsed, onToggleCollapse: toggleCollapsed };

  return (
    <div className="min-h-screen bg-[--color-surface]">

      {/* ── Desktop / Tablet sidebar (fixed) ── */}
      <div
        className={clsx(
          "fixed inset-y-0 left-0 z-30 hidden md:flex",
          "transition-[width] duration-[--duration-base]",
          collapsed ? "w-[72px]" : "w-[240px]"
        )}
      >
        <Sidebar {...sidebarProps} />
      </div>

      {/* ── Mobile drawer ── */}
      <>
        {/* Backdrop */}
        <div
          className={clsx(
            "fixed inset-0 z-40 md:hidden",
            "bg-slate-900/60 backdrop-blur-sm",
            "transition-opacity duration-[--duration-slow]",
            drawerOpen ? "opacity-100 pointer-events-auto" : "opacity-0 pointer-events-none"
          )}
          onClick={() => setDrawerOpen(false)}
          aria-hidden="true"
        />

        {/* Drawer panel */}
        <div
          ref={drawerRef}
          className={clsx(
            "fixed inset-y-0 left-0 z-50 w-[240px] md:hidden",
            "transition-transform duration-[--duration-slow]",
            drawerOpen ? "translate-x-0" : "-translate-x-full"
          )}
          aria-label="Navigation drawer"
          aria-modal="true"
          role="dialog"
        >
          <Sidebar {...sidebarProps} collapsed={false} />
        </div>
      </>

      {/* ── Mobile top bar (hamburger) ── */}
      <header className="fixed top-0 left-0 right-0 z-20 h-12 bg-white dark:bg-slate-950 border-b border-slate-100 dark:border-slate-800 flex items-center px-4 md:hidden">
        <button
          onClick={() => setDrawerOpen(true)}
          className="w-8 h-8 flex items-center justify-center rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          aria-label="Open navigation"
          aria-expanded={drawerOpen}
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
            <line x1="3" y1="6" x2="21" y2="6" /><line x1="3" y1="12" x2="21" y2="12" /><line x1="3" y1="18" x2="21" y2="18" />
          </svg>
        </button>
        <div className="ml-3 font-semibold text-navy-600 dark:text-slate-100 text-sm tracking-tight">AUDITLY</div>
      </header>

      {/* ── Content area ── */}
      <main
        className={clsx(
          "transition-[margin] duration-[--duration-base]",
          "pt-12 md:pt-0",          // offset for mobile top bar
          collapsed ? "md:ml-[72px]" : "md:ml-[240px]"
        )}
      >
        <div
          className={clsx(
            "mx-auto px-6 py-8",
            wide ? "max-w-7xl" : "max-w-6xl"
          )}
        >
          {children}
        </div>
      </main>
    </div>
  );
}
