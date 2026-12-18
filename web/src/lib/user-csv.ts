export interface CsvUser {
  name: string;
  email: string;
  role: "ADMIN" | "WAREHOUSE_MANAGER";
}

/** Splits one CSV line, honouring quoted fields. */
function cells(line: string, separator: string): string[] {
  const out: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i]!;
    if (quoted) {
      if (c !== '"') cell += c;
      else if (line[i + 1] === '"') cell += line[++i];
      else quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === separator) {
      out.push(cell.trim());
      cell = "";
    } else cell += c;
  }
  out.push(cell.trim());
  return out;
}

/** Reads rows of name, email and an optional role. A header row is allowed. */
export function parseUserCsv(text: string): { users: CsvUser[]; errors: string[] } {
  const lines = text.replace(/^\uFEFF/, "").split(/\r\n|\r|\n/);
  // Excel writes semicolons in some regions.
  const separator = lines[0]?.includes(";") && !lines[0].includes(",") ? ";" : ",";
  const users: CsvUser[] = [];
  const errors: string[] = [];
  const header = cells(lines[0] ?? "", separator).map((h) => h.toLowerCase());
  const hasHeader = header.includes("email");
  const column = (name: string, fallback: number) => {
    const at = header.indexOf(name);
    return hasHeader && at >= 0 ? at : fallback;
  };

  lines.forEach((line, i) => {
    if (!line.trim() || (i === 0 && hasHeader)) return;
    const row = cells(line, separator);
    const name = row[column("name", 0)] ?? "";
    const email = (row[column("email", 1)] ?? "").toLowerCase();
    const role = (row[column("role", 2)] ?? "").toLowerCase();
    if (name.length < 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      errors.push(`Line ${i + 1}: needs a name and a valid email.`);
    } else if (!["", "admin", "administrator", "manager", "warehouse manager"].includes(role)) {
      errors.push(`Line ${i + 1}: role must be Admin or Warehouse Manager.`);
    } else {
      users.push({ name, email, role: role.startsWith("admin") ? "ADMIN" : "WAREHOUSE_MANAGER" });
    }
  });
  return { users, errors };
}

/** A CSV cell that a spreadsheet will not run as a formula. */
export function csvCell(value: string): string {
  const safe = /^[=+\-@]/.test(value) ? `'${value}` : value;
  return `"${safe.replace(/"/g, '""')}"`;
}
