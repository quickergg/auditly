// src/components/Sidebar.tsx
"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState, useEffect, useRef } from "react";
import { clsx } from "clsx";
import { NavGroupConfig } from "@/lib/nav-config";
import { ThemeSwitchRow } from "./ThemeToggle";
import { AuditlyLogo } from "./branding/AuditlyLogo";

// ── SVG Icons ────────────────────────────────────────────────

function IconDashboard() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="3" width="7" height="7" rx="1" /><rect x="14" y="3" width="7" height="7" rx="1" />
      <rect x="3" y="14" width="7" height="7" rx="1" /><rect x="14" y="14" width="7" height="7" rx="1" />
    </svg>
  );
}

function IconClasses() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M22 19a2 2 0 01-2 2H4a2 2 0 01-2-2V5a2 2 0 012-2h5l2 3h9a2 2 0 012 2z" />
    </svg>
  );
}

function IconNotifications() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M18 8A6 6 0 006 8c0 7-3 9-3 9h18s-3-2-3-9" /><path d="M13.73 21a2 2 0 01-3.46 0" />
    </svg>
  );
}

function IconUsers() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2" /><circle cx="9" cy="7" r="4" />
      <path d="M23 21v-2a4 4 0 00-3-3.87M16 3.13a4 4 0 010 7.75" />
    </svg>
  );
}

function IconCalendar() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="4" width="18" height="18" rx="2" ry="2" /><line x1="16" y1="2" x2="16" y2="6" />
      <line x1="8" y1="2" x2="8" y2="6" /><line x1="3" y1="10" x2="21" y2="10" />
    </svg>
  );
}

function IconExams() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z" /><polyline points="14 2 14 8 20 8" />
      <line x1="16" y1="13" x2="8" y2="13" /><line x1="16" y1="17" x2="8" y2="17" /><polyline points="10 9 9 9 8 9" />
    </svg>
  );
}

function IconReports() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z" /><polyline points="14 2 14 8 20 8" />
      <line x1="8" y1="13" x2="16" y2="13" /><line x1="8" y1="17" x2="12" y2="17" />
    </svg>
  );
}

function IconBrain() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M9.5 2A2.5 2.5 0 007 4.5v.5H6a4 4 0 00-4 4v1a4 4 0 004 4h.5v.5A2.5 2.5 0 009.5 17h1a2.5 2.5 0 002.5-2.5V14h.5a4 4 0 004-4v-1a4 4 0 00-4-4H13v-.5A2.5 2.5 0 0010.5 2h-1z" />
      <line x1="9" y1="9" x2="9" y2="12" /><line x1="12" y1="9" x2="12" y2="12" />
    </svg>
  );
}

function IconTrendingUp() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="23 6 13.5 15.5 8.5 10.5 1 18" />
      <polyline points="17 6 23 6 23 12" />
    </svg>
  );
}

function IconStudents() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M20 21v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2" />
      <circle cx="12" cy="7" r="4" />
    </svg>
  );
}

function IconLogout() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4" /><polyline points="16 17 21 12 16 7" /><line x1="21" y1="12" x2="9" y2="12" />
    </svg>
  );
}

function IconSidebarCollapse() {
  return (
    <svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
      <rect x="2" y="3" width="16" height="14" rx="2" />
      <line x1="7" y1="3" x2="7" y2="17" />
      <polyline points="11 7.5 8.5 10 11 12.5" />
    </svg>
  );
}

function IconSidebarExpand() {
  return (
    <svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
      <rect x="2" y="3" width="16" height="14" rx="2" />
      <line x1="7" y1="3" x2="7" y2="17" />
      <polyline points="9 7.5 11.5 10 9 12.5" />
    </svg>
  );
}

const ICON_MAP: Record<string, React.ReactNode> = {
  dashboard: <IconDashboard />,
  classes: <IconClasses />,
  notifications: <IconNotifications />,
  users: <IconUsers />,
  "academic-years": <IconCalendar />,
  exams: <IconExams />,
  reports: <IconReports />,
  intelligence: <IconBrain />,
  trends: <IconTrendingUp />,
  students: <IconStudents />,
};

// ── Component ────────────────────────────────────────────────

interface SidebarProps {
  navGroups: NavGroupConfig[];
  userName: string;
  userEmail: string;
  role: string;
  unreadCount: number;
  collapsed: boolean;
  onToggleCollapse?: () => void;
}

export function Sidebar({
  navGroups,
  userName,
  userEmail,
  role,
  unreadCount,
  collapsed,
  onToggleCollapse,
}: SidebarProps) {
  const pathname = usePathname();
  const router   = useRouter();

  const initials = userName
    .split(" ")
    .map((n) => n[0] ?? "")
    .join("")
    .slice(0, 2)
    .toUpperCase();

  const roleLabel =
    role === "FACULTY" ? "Faculty" :
    role === "ADMIN"   ? "Admin"   :
    role === "STUDENT" ? "Student" : role;

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  }

  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [dropdownAnchor, setDropdownAnchor] = useState<DOMRect | null>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const triggerRef  = useRef<HTMLButtonElement>(null);

  // Stale anchor when sidebar resizes — close and reanchor on next open
  useEffect(() => {
    setDropdownOpen(false);
  }, [collapsed]);

  // Outside-click / Escape — excludes the trigger to prevent open→close→open flicker
  useEffect(() => {
    if (!dropdownOpen) return;
    function handleClick(e: MouseEvent) {
      const t = e.target as Node;
      if (dropdownRef.current?.contains(t) || triggerRef.current?.contains(t)) return;
      setDropdownOpen(false);
    }
    function handleKey(e: KeyboardEvent) {
      if (e.key === "Escape") setDropdownOpen(false);
    }
    document.addEventListener("mousedown", handleClick);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handleClick);
      document.removeEventListener("keydown", handleKey);
    };
  }, [dropdownOpen]);

  function handleToggleDropdown() {
    if (!dropdownOpen && triggerRef.current) {
      setDropdownAnchor(triggerRef.current.getBoundingClientRect());
    }
    setDropdownOpen((v) => !v);
  }

  return (
    <aside
      className={clsx(
        "flex flex-col bg-white dark:bg-zinc-900 border-r border-slate-100 dark:border-zinc-700 shadow-sidebar h-full",
        "transition-[width] duration-[--duration-base]",
        collapsed ? "w-[72px]" : "w-[240px]"
      )}
    >
      {/* Brand block */}
      <div
        className={clsx(
          "flex items-center border-b border-slate-100 dark:border-zinc-700",
          collapsed ? "px-[18px] py-5 justify-center" : "px-4 py-5 gap-3"
        )}
      >
        {collapsed ? (
          /* ── Collapsed: logo crossfades into expand icon on hover ── */
          <div
            className="relative group hidden md:flex items-center justify-center cursor-pointer w-8 h-8"
            onClick={onToggleCollapse}
            role="button"
            tabIndex={0}
            aria-label="Expand sidebar"
            onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onToggleCollapse?.(); } }}
          >
            {/* Logo — fades out on hover */}
            <div className="absolute inset-0 rounded-xl bg-brand-600 text-white flex items-center justify-center select-none transition-opacity duration-[150ms] ease-out group-hover:opacity-0">
              <AuditlyLogo size={20} />
            </div>
            {/* Expand icon — fades in on hover, exact same footprint */}
            <div
              className="absolute inset-0 flex items-center justify-center text-slate-500 dark:text-zinc-400 opacity-0 group-hover:opacity-100 transition-opacity duration-[150ms] ease-out"
              aria-hidden="true"
            >
              <IconSidebarExpand />
            </div>
          </div>
        ) : (
          /* ── Expanded: logo + text + collapse button ── */
          <>
            <div className="w-8 h-8 rounded-xl bg-brand-600 text-white flex items-center justify-center shrink-0 select-none">
              <AuditlyLogo size={20} />
            </div>
            <div className="min-w-0 flex-1">
              <div className="font-semibold text-navy-600 dark:text-zinc-100 tracking-tight text-sm leading-tight">AUDITLY</div>
            </div>
            {onToggleCollapse && (
              <button
                onClick={onToggleCollapse}
                title="Collapse sidebar"
                className="hidden md:flex w-6 h-6 items-center justify-center rounded-md text-slate-400 hover:text-slate-600 dark:hover:text-zinc-300 hover:bg-slate-100 dark:hover:bg-zinc-700 transition-colors shrink-0"
                aria-label="Collapse sidebar"
              >
                <IconSidebarCollapse />
              </button>
            )}
          </>
        )}
      </div>

      {/* Role chip */}
      {!collapsed && (
        <div className="mx-4 mt-3 mb-1">
          <span className="text-[10px] font-semibold uppercase tracking-widest text-brand-600 bg-brand-50 rounded-full px-2.5 py-0.5">
            {roleLabel} Portal
          </span>
        </div>
      )}

      {/* Navigation */}
      <nav className={clsx("flex-1 py-2", collapsed ? "overflow-hidden" : "overflow-y-auto")} aria-label="Main navigation">
        {navGroups.map((group) => (
          <div key={group.label}>
            {!collapsed ? (
              <div className="text-[9px] font-bold uppercase tracking-[0.12em] text-slate-400 dark:text-zinc-600 px-4 pt-4 pb-1 select-none">
                {group.label}
              </div>
            ) : (
              <div className="pt-3" />
            )}

            {group.items.map((item) => {
              const active = item.isActive(pathname);
              const badge  = item.badgeKey === "notifications" ? unreadCount : 0;

              return (
                <div key={item.href} className="relative group mx-2">
                  <Link
                    href={item.href}
                    className={clsx(
                      "flex items-center gap-3 py-2.5 rounded-lg text-sm",
                      "transition-all duration-[--duration-base]",
                      collapsed
                        ? "justify-center w-10 mx-auto px-0"
                        : "px-4",
                      active
                        ? "bg-brand-100 text-brand-700 font-semibold dark:bg-brand-900/40 dark:text-brand-300"
                        : "text-slate-500 dark:text-zinc-400 font-medium hover:bg-slate-50 dark:hover:bg-zinc-700/60 hover:text-slate-800 dark:hover:text-zinc-200 hover:translate-x-[1px]"
                    )}
                    style={active ? { boxShadow: "inset 3px 0 0 #800000" } : undefined}
                    aria-current={active ? "page" : undefined}
                  >
                    <span className="shrink-0 flex items-center justify-center">
                      {ICON_MAP[item.iconKey]}
                    </span>
                    {!collapsed && <span className="flex-1">{item.label}</span>}
                    {!collapsed && badge > 0 && (
                      <span className="bg-brand-600 text-white text-[10px] font-bold rounded-full px-1.5 py-0.5 min-w-[18px] text-center leading-none">
                        {badge > 99 ? "99+" : badge}
                      </span>
                    )}
                    {collapsed && badge > 0 && (
                      <span className="absolute top-0.5 right-0.5 w-2 h-2 bg-brand-600 rounded-full" aria-label={`${badge} unread`} />
                    )}
                  </Link>

                  {/* Active dot indicator when collapsed */}
                  {/* {collapsed && active && (
                    <span className="absolute -bottom-0.5 left-1/2 -translate-x-1/2 w-1.5 h-1.5 rounded-full bg-brand-600 pointer-events-none" />
                  )} */}

                  {/* Tooltip when collapsed */}
                  {collapsed && (
                    <div className="absolute left-[80px] top-1/2 -translate-y-1/2 z-50 pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity duration-[120ms]">
                      <div className="bg-zinc-700 text-white text-xs px-2.5 py-1.5 rounded-lg shadow-dropdown whitespace-nowrap">
                        {item.label}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        ))}
      </nav>

      {/* Bottom user block — trigger only, dropdown is fixed-positioned below */}
      <div className="border-t border-slate-100 dark:border-zinc-700 p-3">
        {!collapsed ? (
          /* Expanded: full profile row */
          <button
            ref={triggerRef}
            onClick={handleToggleDropdown}
            className="flex items-center gap-2.5 w-full px-2 py-2.5 rounded-lg hover:bg-slate-50 dark:hover:bg-zinc-700/60 transition-colors cursor-pointer group"
            aria-expanded={dropdownOpen}
            aria-haspopup="true"
          >
            <div className="w-8 h-8 rounded-full bg-navy-600 text-white text-xs font-semibold flex items-center justify-center shrink-0 select-none">
              {initials}
            </div>
            <div className="min-w-0 flex-1 text-left">
              <div className="text-sm font-medium text-slate-800 dark:text-zinc-200 truncate leading-tight">{userName}</div>
              <div className="text-xs text-slate-400 dark:text-zinc-500 truncate leading-tight">{userEmail}</div>
            </div>
            <svg
              className={["w-4 h-4 text-slate-400 shrink-0 transition-transform duration-200", dropdownOpen ? "rotate-180" : ""].join(" ")}
              fill="none" stroke="currentColor" viewBox="0 0 24 24"
            >
              <polyline points="6 9 12 15 18 9" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/>
            </svg>
          </button>
        ) : (
          /* Collapsed: avatar button */
          <div className="flex flex-col items-center gap-2">
            <button
              ref={triggerRef}
              onClick={handleToggleDropdown}
              title={userName}
              className="w-8 h-8 rounded-full bg-navy-600 text-white text-xs font-semibold flex items-center justify-center select-none hover:ring-2 hover:ring-brand-400 transition-all"
              aria-expanded={dropdownOpen}
              aria-haspopup="true"
            >
              {initials}
            </button>
          </div>
        )}
      </div>

      {/* Profile dropdown — fixed position, fully detached from sidebar layout flow */}
      {dropdownOpen && dropdownAnchor && (
        <div
          ref={dropdownRef}
          className="fixed z-[200] w-60 bg-white dark:bg-zinc-800 rounded-xl shadow-dropdown border border-slate-100 dark:border-zinc-700 overflow-hidden animate-in"
          style={{
            bottom: window.innerHeight - dropdownAnchor.top + 8,
            left: Math.max(8, dropdownAnchor.left),
          }}
        >
          {/* User header */}
          <div className="px-4 py-3 border-b border-slate-100 dark:border-zinc-700">
            <p className="text-sm font-semibold text-slate-900 dark:text-zinc-100 truncate">{userName}</p>
            <p className="text-xs text-slate-400 dark:text-zinc-500 mt-0.5">{roleLabel}</p>
          </div>
          {/* Navigation items */}
          <div className="py-1">
            <Link
              href="/profile"
              onClick={() => setDropdownOpen(false)}
              className="flex items-center gap-2.5 px-4 py-2.5 text-sm text-slate-600 dark:text-zinc-300 hover:bg-slate-50 dark:hover:bg-zinc-700/60 hover:text-slate-900 dark:hover:text-zinc-100 transition-colors"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z"/></svg>
              Profile
            </Link>
            <Link
              href="/change-password"
              onClick={() => setDropdownOpen(false)}
              className="flex items-center gap-2.5 px-4 py-2.5 text-sm text-slate-600 dark:text-zinc-300 hover:bg-slate-50 dark:hover:bg-zinc-700/60 hover:text-slate-900 dark:hover:text-zinc-100 transition-colors"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><rect x="3" y="11" width="18" height="11" rx="2" ry="2" strokeWidth={1.8}/><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M7 11V7a5 5 0 0110 0v4"/></svg>
              Change Password
            </Link>
          </div>
          {/* Theme row */}
          <div className="border-t border-slate-100 dark:border-zinc-700 py-1">
            <ThemeSwitchRow />
          </div>
          <div className="border-t border-slate-100 dark:border-zinc-700 py-1">
            <button
              onClick={() => { setDropdownOpen(false); logout(); }}
              className="flex items-center gap-2.5 px-4 py-2.5 text-sm text-red-500 hover:bg-red-50 dark:hover:bg-red-950/40 hover:text-red-700 transition-colors w-full text-left"
            >
              <IconLogout />
              Sign out
            </button>
          </div>
        </div>
      )}
    </aside>
  );
}
