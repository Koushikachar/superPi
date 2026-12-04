import { NextResponse } from "next/server";
import { shopifyApp, verifyShopifyRequest, validShop } from "@/lib/shopify";
export const dynamic = "force-dynamic";
/** The "App URL": Shopify opens this when a seller installs or opens the app from Shopify. A signed request goes straight on to the consent page. */
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams, app = shopifyApp(), shop = q.get("shop") ?? "", site = (process.env.NEXT_PUBLIC_SITE_URL ?? "").trim().replace(/\/$/, "") || new URL(req.url).origin;
  if (!app || !validShop(shop) || !verifyShopifyRequest(q, app.secret)) return NextResponse.redirect(new URL("/integrations", site));
  return NextResponse.redirect(new URL(`/api/shopify/connect?shop=${shop}`, site));
}
