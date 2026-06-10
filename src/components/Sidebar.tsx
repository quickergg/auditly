// src/components/Sidebar.tsx
"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { clsx } from "clsx";
import { NavGroupConfig } from "@/lib/nav-config";
import { ThemeToggle } from "./ThemeToggle";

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

function IconLogout() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4" /><polyline points="16 17 21 12 16 7" /><line x1="21" y1="12" x2="9" y2="12" />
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
};

// ── Component ────────────────────────────────────────────────

interface SidebarProps {
  navGroups: NavGroupConfig[];
  userName: string;
  userEmail: string;
  role: string;
  unreadCount: number;
  collapsed: boolean;
}

export function Sidebar({
  navGroups,
  userName,
  userEmail,
  role,
  unreadCount,
  collapsed,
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

  return (
    <aside
      className={clsx(
        "flex flex-col bg-white dark:bg-slate-950 border-r border-slate-100 dark:border-slate-800 shadow-sidebar h-full",
        "transition-[width] duration-[--duration-base]",
        collapsed ? "w-[72px]" : "w-[240px]"
      )}
    >
      {/* Brand block */}
      <div
        className={clsx(
          "flex items-center gap-3 border-b border-slate-100 dark:border-slate-800",
          collapsed ? "px-[18px] py-5 justify-center" : "px-4 py-5"
        )}
      >
        <div className="w-8 h-8 rounded-xl bg-brand-600 text-white font-bold text-sm flex items-center justify-center shrink-0 select-none">
          A
        </div>
        {!collapsed && (
          <div className="min-w-0">
            <div className="font-semibold text-navy-600 dark:text-navy-300 tracking-tight text-sm leading-tight">AUDITLY</div>
            <div className="text-xs text-slate-400 dark:text-slate-500 leading-tight">Academic Audit Platform</div>
          </div>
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
      <nav className="flex-1 overflow-y-auto py-2" aria-label="Main navigation">
        {navGroups.map((group) => (
          <div key={group.label}>
            {!collapsed ? (
              <div className="text-[9px] font-bold uppercase tracking-[0.12em] text-slate-400 dark:text-slate-600 px-4 pt-4 pb-1 select-none">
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
                        : "text-slate-500 dark:text-slate-400 font-medium hover:bg-slate-50 dark:hover:bg-slate-800/60 hover:text-slate-800 dark:hover:text-slate-200 hover:translate-x-[1px]"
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
                  {collapsed && active && (
                    <span className="absolute -bottom-0.5 left-1/2 -translate-x-1/2 w-1.5 h-1.5 rounded-full bg-brand-600 pointer-events-none" />
                  )}

                  {/* Tooltip when collapsed */}
                  {collapsed && (
                    <div className="absolute left-[80px] top-1/2 -translate-y-1/2 z-50 pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity duration-[120ms]">
                      <div className="bg-navy-600 text-white text-xs px-2.5 py-1.5 rounded-lg shadow-dropdown whitespace-nowrap">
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

      {/* Bottom user block */}
      <div className="border-t border-slate-100 dark:border-slate-800 p-3 space-y-0.5">
        {!collapsed ? (
          <>
            <div className="flex items-center gap-2.5 px-2 py-2">
              <div className="w-8 h-8 rounded-full bg-navy-600 text-white text-xs font-semibold flex items-center justify-center shrink-0 select-none">
                {initials}
              </div>
              <div className="min-w-0">
                <div className="text-sm font-medium text-slate-800 dark:text-slate-200 truncate">{userName}</div>
                <div className="text-xs text-slate-400 dark:text-slate-500 truncate">{userEmail}</div>
              </div>
            </div>
            <Link
              href="/account/profile"
              className="flex items-center gap-2 px-3 py-2 text-sm text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/60 rounded-lg transition-colors w-full"
            >
              Account &amp; Profile
            </Link>
            <div className="flex items-center gap-1 px-1">
              <ThemeToggle className="text-slate-400 dark:text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800/60 hover:text-slate-600" />
            </div>
            <button
              onClick={logout}
              className="flex items-center gap-2 px-3 py-2 text-sm text-slate-500 dark:text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 rounded-lg transition-colors w-full"
            >
              <IconLogout />
              Sign out
            </button>
          </>
        ) : (
          <div className="flex flex-col items-center gap-2">
            <div className="w-8 h-8 rounded-full bg-navy-600 text-white text-xs font-semibold flex items-center justify-center select-none">
              {initials}
            </div>
            <ThemeToggle className="text-slate-400 dark:text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800/60" />
            <button
              onClick={logout}
              title="Sign out"
              className="flex items-center justify-center w-8 h-8 rounded-lg text-slate-400 dark:text-slate-500 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors"
            >
              <IconLogout />
            </button>
          </div>
        )}
      </div>
    </aside>
  );
}
