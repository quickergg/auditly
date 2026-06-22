// src/lib/nav-config.ts

export type IconKey =
  | "dashboard"
  | "classes"
  | "notifications"
  | "users"
  | "academic-years"
  | "exams"
  | "reports"
  | "intelligence"
  | "trends"
  | "students";

export type NavRole = "faculty" | "admin" | "student";

export interface NavItemConfig {
  href: string;
  label: string;
  iconKey: IconKey;
  isActive: (pathname: string) => boolean;
  badgeKey?: "notifications";
}

export interface NavGroupConfig {
  label: string;
  items: NavItemConfig[];
}

export const facultyNav: NavGroupConfig[] = [
  {
    label: "OVERVIEW",
    items: [
      {
        href: "/faculty",
        label: "Dashboard",
        iconKey: "dashboard",
        isActive: (p) => p === "/faculty",
      },
    ],
  },
  {
    label: "ACADEMIC",
    items: [
      {
        href: "/faculty/classes",
        label: "Classes",
        iconKey: "classes",
        isActive: (p) =>
          p.startsWith("/faculty/classes") ||
          p.startsWith("/faculty/exams") ||
          p.startsWith("/faculty/attempts"),
      },
    ],
  },
  {
    label: "ANALYTICS",
    items: [
      {
        href: "/faculty/analytics",
        label: "Analytics",
        iconKey: "intelligence",
        isActive: (p) => p.startsWith("/faculty/analytics"),
      },
      {
        href: "/faculty/students",
        label: "Students",
        iconKey: "students",
        isActive: (p) => p.startsWith("/faculty/students"),
      },
      {
        href: "/faculty/trends",
        label: "Trends",
        iconKey: "trends",
        isActive: (p) => p.startsWith("/faculty/trends"),
      },
    ],
  },
  {
    label: "COMMUNICATION",
    items: [
      {
        href: "/faculty/notifications",
        label: "Notifications",
        iconKey: "notifications",
        isActive: (p) => p.startsWith("/faculty/notifications"),
        badgeKey: "notifications",
      },
    ],
  },
];

export const adminNav: NavGroupConfig[] = [
  {
    label: "OVERVIEW",
    items: [
      {
        href: "/admin",
        label: "Dashboard",
        iconKey: "dashboard",
        isActive: (p) => p === "/admin",
      },
    ],
  },
  {
    label: "MANAGEMENT",
    items: [
      {
        href: "/admin/users",
        label: "Users",
        iconKey: "users",
        isActive: (p) => p.startsWith("/admin/users"),
      },
      {
        href: "/admin/academic-years",
        label: "Academic Years",
        iconKey: "academic-years",
        isActive: (p) => p.startsWith("/admin/academic-years"),
      },
    ],
  },
  {
    label: "ANALYTICS",
    items: [
      {
        href: "/admin/reports",
        label: "Exports",
        iconKey: "reports",
        isActive: (p) => p.startsWith("/admin/reports"),
      },
      {
        href: "/admin/intelligence",
        label: "Analytics",
        iconKey: "intelligence",
        isActive: (p) => p.startsWith("/admin/intelligence"),
      },
      {
        href: "/admin/trends",
        label: "Trends",
        iconKey: "trends",
        isActive: (p) => p.startsWith("/admin/trends"),
      },
    ],
  },
  {
    label: "COMMUNICATION",
    items: [
      {
        href: "/admin/notifications",
        label: "Notifications",
        iconKey: "notifications",
        isActive: (p) => p.startsWith("/admin/notifications"),
        badgeKey: "notifications",
      },
    ],
  },
];

export const studentNav: NavGroupConfig[] = [
  {
    label: "OVERVIEW",
    items: [
      {
        href: "/student",
        label: "Dashboard",
        iconKey: "dashboard",
        isActive: (p) => p === "/student",
      },
    ],
  },
  {
    label: "ACADEMIC",
    items: [
      {
        href: "/student/exams",
        label: "My Exams",
        iconKey: "exams",
        isActive: (p) => p.startsWith("/student/exams"),
      },
    ],
  },
  {
    label: "COMMUNICATION",
    items: [
      {
        href: "/student/notifications",
        label: "Notifications",
        iconKey: "notifications",
        isActive: (p) => p.startsWith("/student/notifications"),
        badgeKey: "notifications",
      },
    ],
  },
];

export function getNavForRole(role: NavRole): NavGroupConfig[] {
  switch (role) {
    case "faculty": return facultyNav;
    case "admin":   return adminNav;
    case "student": return studentNav;
  }
}
