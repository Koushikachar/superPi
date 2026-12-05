import { NextResponse } from "next/server"; import { cookies } from "next/headers"; import { timingSafeEqual } from "crypto";
import { ctx } from "@/lib/ctx"; import { db } from "@/lib/db"; import { exchangeCode } from "@/lib/amazon"; import { encrypt, encryptionReady } from "@/lib/secrets";
export const dynamic = "force-dynamic";
const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
/** Step 2: Amazon sends the owner back with a one-time code. The state must match the cookie from step 1, for the same business. */
export async function GET(req: Request) {
  const u = new URL(req.url), q = u.searchParams, c = await ctx(), [state = "", orgId = ""] = ((await cookies()).get("amz_state")?.value ?? "").split(".");
  const end = (k: "e" | "ok", m: string) => { const r = NextResponse.redirect(new URL(`/integrations?${k}=${encodeURIComponent(m)}`, req.url)); r.cookies.set("amz_state", "", { path: "/api/amazon", maxAge: 0 }); return r; };
  if (c.role !== "OWNER") return end("e", "Only the owner can manage integrations");
  if (!state || !same(state, q.get("state") ?? "") || orgId !== c.orgId) return end("e", "That Amazon link has expired. Press Connect with Amazon again");
  const code = q.get("spapi_oauth_code") ?? "", sellerId = q.get("selling_partner_id") ?? ""; if (!code || code.length > 500 || !/^[A-Z0-9]{10,20}$/.test(sellerId)) return end("e", "Amazon didn't finish connecting. Try again");
  if (!encryptionReady()) return end("e", "Set APP_ENC_KEY on the server first");
  try {
    const site = (process.env.NEXT_PUBLIC_SITE_URL ?? "").trim().replace(/\/$/, "") || u.origin, secretEnc = encrypt(JSON.stringify({ refreshToken: await exchangeCode(code, `${site}/api/amazon/callback`) })), config = { sellerId, via: "oauth" };
    await db.connection.upsert({ where: { orgId_provider: { orgId: c.orgId, provider: "AMAZON" } }, update: { config, secretEnc, lastError: null, lastSyncAt: null }, create: { orgId: c.orgId, provider: "AMAZON", config, secretEnc } });
    await db.auditLog.create({ data: { orgId: c.orgId, actorId: c.user.id, action: "connection.saved", detail: { provider: "AMAZON", via: "oauth" } } });
  } catch { return end("e", "Amazon refused the connection. Try again, or use the key form"); }
  return end("ok", "Amazon is connected. Press Sync now to bring in orders.");
}
