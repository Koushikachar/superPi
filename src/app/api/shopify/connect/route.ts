import { NextResponse } from "next/server"; import { randomBytes } from "crypto";
import { ctx } from "@/lib/ctx"; import { SCOPES, cleanShop, shopifyApp, validShop } from "@/lib/shopify"; import { encryptionReady } from "@/lib/secrets";
export const dynamic = "force-dynamic";
/** Step 1 of one-click Shopify: send the owner to their store's consent page with a random, single-use state tied to their business and that store. */
export async function GET(req: Request) {
  const c = await ctx(), app = shopifyApp(), u = new URL(req.url), shop = cleanShop(u.searchParams.get("shop")), site = (process.env.NEXT_PUBLIC_SITE_URL ?? "").trim().replace(/\/$/, "") || u.origin;
  const back = (e: string) => NextResponse.redirect(new URL(`/integrations?e=${encodeURIComponent(e)}`, req.url));
  if (c.role !== "OWNER") return back("Only the owner can manage integrations");
  if (!app || !encryptionReady()) return back("One-click Shopify isn't set up yet");
  if (!validShop(shop)) return back("Enter your store address, like mystore.myshopify.com");
  const state = randomBytes(24).toString("hex"), to = new URL(`https://${shop}/admin/oauth/authorize`);
  to.search = new URLSearchParams({ client_id: app.id, scope: SCOPES, redirect_uri: `${site}/api/shopify/callback`, state }).toString();
  const res = NextResponse.redirect(to); res.cookies.set("shp_state", `${state}|${c.orgId}|${shop}`, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/api/shopify", maxAge: 900 }); return res;
}
