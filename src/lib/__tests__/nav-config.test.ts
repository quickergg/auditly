// src/lib/__tests__/nav-config.test.ts
import { describe, it, expect } from "vitest";
import { facultyNav, adminNav, studentNav, getNavForRole } from "../nav-config";

describe("nav-config", () => {
  it("facultyNav has 3 groups", () => {
    expect(facultyNav.length).toBe(3);
  });

  it("adminNav has 3 groups", () => {
    expect(adminNav.length).toBe(3);
  });

  it("studentNav has 3 groups", () => {
    expect(studentNav.length).toBe(3);
  });

  it("every nav item has href, label, iconKey", () => {
    const allConfigs = [facultyNav, adminNav, studentNav];
    for (const config of allConfigs) {
      for (const group of config) {
        for (const item of group.items) {
          expect(item.href).toBeTruthy();
          expect(item.label).toBeTruthy();
          expect(item.iconKey).toBeTruthy();
        }
      }
    }
  });

  it("faculty Dashboard isActive returns true for /faculty exactly", () => {
    const dashboardItem = facultyNav[0].items[0];
    expect(dashboardItem.isActive("/faculty")).toBe(true);
    expect(dashboardItem.isActive("/faculty/classes")).toBe(false);
  });

  it("faculty Classes isActive returns true for /faculty/exams/* paths", () => {
    const classesItem = facultyNav[1].items[0];
    expect(classesItem.isActive("/faculty/exams/abc123")).toBe(true);
    expect(classesItem.isActive("/faculty/attempts/xyz")).toBe(true);
  });

  it("getNavForRole returns correct config", () => {
    expect(getNavForRole("faculty")).toBe(facultyNav);
    expect(getNavForRole("admin")).toBe(adminNav);
    expect(getNavForRole("student")).toBe(studentNav);
  });
});
