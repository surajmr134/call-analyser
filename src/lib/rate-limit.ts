import { sql } from "./db";

export async function allowRequest(key: string, limit: number, windowMs: number): Promise<boolean> {
  const resetAt = new Date(Date.now() + windowMs).toISOString();
  const rows = await sql<{ count: number }>(
    `insert into rate_limits (key, count, reset_at)
     values ($1, 1, $2::timestamptz)
     on conflict (key) do update set
       count = case when rate_limits.reset_at <= now() then 1 else rate_limits.count + 1 end,
       reset_at = case when rate_limits.reset_at <= now() then excluded.reset_at else rate_limits.reset_at end
     returning count`,
    [key, resetAt],
  );
  return (rows[0]?.count ?? limit + 1) <= limit;
}

export function requestAddress(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  const realIp = request.headers.get("x-real-ip")?.trim();
  return forwarded || realIp || "unknown";
}
