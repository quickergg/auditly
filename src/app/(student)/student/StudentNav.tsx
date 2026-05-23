"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { clsx } from "clsx";

const links = [
  { href: "/student",               label: "Dashboard", exact: true },
  { href: "/student/exams",         label: "Exams",     exact: false },
  { href: "/student/notifications", label: "Notifications", exact: false },
];

export function StudentNav() {
  const pathname = usePathname();
  return (
    <nav className="flex items-center gap-0.5">
      {links.map((l) => {
        const active = l.exact ? pathname === l.href : pathname.startsWith(l.href);
        return (
          <Link
            key={l.href}
            href={l.href}
            className={clsx(
              "px-3 py-1.5 rounded-lg text-sm font-medium transition-colors",
              active
                ? "bg-indigo-50 text-indigo-700"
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
