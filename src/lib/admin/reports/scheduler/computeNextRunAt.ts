import type { ReportFrequency } from "@/lib/admin/reports/scheduledReports";

export function computeNextRunAt(frequency: ReportFrequency, from: Date): Date | null {
  const d = new Date(from); // copy — do not mutate input
  switch (frequency) {
    case "ONCE":    return null;
    case "DAILY":   d.setDate(d.getDate() + 1);   return d;
    case "WEEKLY":  d.setDate(d.getDate() + 7);   return d;
    case "MONTHLY": d.setMonth(d.getMonth() + 1); return d;
  }
}
