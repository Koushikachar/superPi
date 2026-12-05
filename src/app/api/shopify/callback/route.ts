import { NextResponse } from "next/server"; import { cookies } from "next/headers";
import { ctx } from "@/lib/ctx"; import { db } from "@/lib/db"; import { SCOPES, same, shopifyApp, shopifyGrant, verifyShopifyRequest, validShop } from "@/lib/shopify"; import { encrypt, encryptionReady } from "@/lib/secrets";
export const dynamic = "force-dynamic";
/** Step 2: Shopify sends the owner back with a one-time code. It must be signed by Shopify and match the state, business and store from step 1. */
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams, c = await ctx(), app = shopifyApp(), [state = "", orgId = "", shop = ""] = ((await cookies()).get("shp_state")?.value ?? "").split("|");
  const end = (k: "e" | "ok", m: string) => { const r = NextResponse.redirect(new URL(`/integrations?${k}=${encodeURIComponent(m)}`, req.url)); r.cookies.set("shp_state", "", { path: "/api/shopify", maxAge: 0 }); return r; };
  if (c.role !== "OWNER") return end("e", "Only the owner can manage integrations");
  if (!app || !encryptionReady()) return end("e", "One-click Shopify isn't set up yet");
  const code = q.get("code") ?? "";
  if (!state || !same(state, q.get("state") ?? "") || orgId !== c.orgId || !validShop(shop) || q.get("shop") !== shop || !code || code.length > 500 || !verifyShopifyRequest(q, app.secret)) return end("e", "That Shopify link has expired or isn't valid. Press Connect with Shopify again");
  try {
    const { scope, ...pair } = await shopifyGrant(shop, { code, expiring: "1" }), got = new Set(scope.split(",").map((s) => s.trim()));
    if (!SCOPES.split(",").every((s) => got.has(s) || got.has(s.replace("read_", "write_")))) return end("e", "Superpi needs permission to read orders, products and stock. Press Connect with Shopify again and allow them");
    const secretEnc = encrypt(JSON.stringify(pair)), config = { shop, via: "oauth" };
    await db.connection.upsert({ where: { orgId_provider: { orgId: c.orgId, provider: "SHOPIFY" } }, update: { config, secretEnc, lastError: null, lastSyncAt: null }, create: { orgId: c.orgId, provider: "SHOPIFY", config, secretEnc } });
    await db.auditLog.create({ data: { orgId: c.orgId, actorId: c.user.id, action: "connection.saved", detail: { provider: "SHOPIFY", shop, via: "oauth" } } });
  } catch { return end("e", "Shopify refused the connection. Try again"); }
  return end("ok", "Shopify is connected. Press Sync now to bring in orders.");
}
