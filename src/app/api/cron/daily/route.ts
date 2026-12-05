import { bearerOk } from "@/lib/cronauth";
import { dailyChannels } from "@/lib/connections"; import { processDue } from "@/lib/webhooks"; import { purgeKeys } from "@/lib/idempotency"; import { GET as expiry } from "../expiry/route";
export const dynamic = "force-dynamic"; export const maxDuration = 60;
/** One daily job for hosts that allow few cron entries (Vercel Hobby): batch-expiry notices, marketplace order imports, watched prices, and webhook retries.
 *  Send  Authorization: Bearer $CRON_SECRET  (Vercel Cron adds it when CRON_SECRET is set). The separate /api/cron/billing and /api/cron/expiry routes keep working too. */
async function run(req: Request) {
  if (!bearerOk(req)) return new Response("Unauthorized", { status: 401 });
  const out: Record<string, unknown> = {}, started = Date.now();
  // Paid plans are off for now (everyone is on Free), so no renewal reminders run here. Add ["billing", billing] back when they return.
  for (const [k, fn] of [["expiry", expiry]] as const) { try { out[k] = await (await fn(req)).json(); } catch (e: any) { out[k] = { error: String(e?.message ?? e).slice(0, 120) }; } }
  out.webhooksRetried = await processDue(50).catch(() => 0); out.keysPurged = (await purgeKeys().catch(() => ({ count: 0 }))).count;
  out.channels = await dailyChannels(started + 30_000).catch(() => ({ error: "failed" })); // last, so a slow marketplace can't stop the jobs above
  return Response.json(out);
}
export const GET = run, POST = run;
