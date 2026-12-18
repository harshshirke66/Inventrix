/**
 * Neon's pooler handles prepared statements, so Prisma's `pgbouncer=true` workaround is not
 * needed there, and it costs several extra round trips on every query.
 */
export function databaseUrl(value: string | undefined): string | undefined {
  if (!value) return value;
  try {
    const url = new URL(value);
    if (!/-pooler\..*\.neon\.tech$/.test(url.hostname)) return value;
    url.searchParams.delete("pgbouncer");
    return url.toString();
  } catch {
    return value;
  }
}
