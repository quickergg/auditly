function escapeField(val: string): string {
  if (val.includes(",") || val.includes('"') || val.includes("\n")) {
    return `"${val.replace(/"/g, '""')}"`;
  }
  return val;
}

export function toCsv(headers: string[], rows: string[][]): string {
  const allRows = [headers, ...rows];
  return allRows.map((row) => row.map(escapeField).join(",")).join("\n");
}
