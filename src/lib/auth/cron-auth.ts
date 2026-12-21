import { timingSafeEqual } from "node:crypto";

/** True for a Vercel Cron call. False when CRON_SECRET isn't set, so a missing setting never opens the route. */
export function isAuthorizedCronRequest(request: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const provided = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  return provided.length === expected.length && timingSafeEqual(provided, expected);
}
