"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { clsx } from "clsx";

function IconGrid() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="3" width="7" height="7" rx="1" />
      <rect x="14" y="3" width="7" height="7" rx="1" />
      <rect x="3" y="14" width="7" height="7" rx="1" />
      <rect x="14" y="14" width="7" height="7" rx="1" />
    </svg>
  );
}

function IconLogout() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4" />
      <polyline points="16 17 21 12 16 7" />
      <line x1="21" y1="12" x2="9" y2="12" />
    </svg>
  );
}

const navItems = [
  { href: "/faculty", label: "Classes", icon: <IconGrid /> },
];

export function AppSidebar() {
  const pathname = usePathname();
  const router = useRouter();

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  }

  function isActive(href: string) {
    if (href === "/faculty") return pathname === "/faculty" || pathname.startsWith("/faculty/");
    return pathname === href;
  }

  return (
    <aside className="fixed inset-y-0 left-0 z-30 flex w-16 flex-col items-center bg-white border-r border-slate-100 shadow-sm py-4">
      {/* Logo mark */}
      <Link
        href="/faculty"
        className="flex items-center justify-center w-9 h-9 rounded-xl bg-indigo-600 text-white font-bold text-lg mb-6 flex-shrink-0 hover:bg-indigo-700 transition-colors"
      >
        A
      </Link>

      {/* Nav items */}
      <nav className="flex flex-col items-center gap-1 flex-1">
        {navItems.map((item) => (
          <Link
            key={item.href}
            href={item.href}
            title={item.label}
            className={clsx(
              "flex items-center justify-center w-10 h-10 rounded-xl transition-colors",
              isActive(item.href)
                ? "bg-indigo-50 text-indigo-600"
                : "text-slate-400 hover:bg-slate-50 hover:text-slate-700"
            )}
          >
            {item.icon}
          </Link>
        ))}
      </nav>

      {/* Logout */}
      <button
        onClick={logout}
        title="Sign out"
        className="flex items-center justify-center w-10 h-10 rounded-xl text-slate-400 hover:bg-red-50 hover:text-red-500 transition-colors"
      >
        <IconLogout />
      </button>
    </aside>
  );
}
