"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { clsx } from "clsx";

const links = [
  { href: "/admin",                label: "Dashboard",      exact: true },
  { href: "/admin/users",          label: "Users",          exact: false },
  { href: "/admin/academic-years", label: "Academic Years", exact: false },
  { href: "/admin/reports",        label: "Reports",        exact: false },
];

export function AdminNav() {
  const pathname = usePathname();
  return (
    <nav className="flex items-center gap-0.5 py-1">
      {links.map((l) => {
        const active = l.exact ? pathname === l.href : pathname.startsWith(l.href);
        return (
          <Link
            key={l.href}
            href={l.href}
            className={clsx(
              "px-3 py-2 rounded-lg text-sm font-medium transition-colors",
              active
                ? "bg-brand-50 text-brand-700"
                : "text-slate-500 hover:text-slate-800 hover:bg-slate-50"
            )}
          >
            {l.label}
          </Link>
        );
      })}
    </nav>
  );
}
