"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { clsx } from "clsx";

const links = [
  {
    href: "/faculty",
    label: "Dashboard",
    isActive: (p: string) => p === "/faculty",
  },
  {
    href: "/faculty/classes",
    label: "Classes",
    // Active for the classes list, any class detail, any exam workflow,
    // and attempt review pages — i.e. all "work" pages.
    isActive: (p: string) =>
      p.startsWith("/faculty/classes") ||
      p.startsWith("/faculty/exams") ||
      p.startsWith("/faculty/attempts"),
  },
  {
    href: "/faculty/notifications",
    label: "Notifications",
    isActive: (p: string) => p.startsWith("/faculty/notifications"),
  },
];

export function FacultyNav() {
  const pathname = usePathname();
  return (
    <nav className="flex items-center gap-0.5">
      {links.map((l) => {
        const active = l.isActive(pathname);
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
