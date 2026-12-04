import { db } from "@/lib/db"; import { shopifyApp, validShop, verifyShopifyWebhook } from "@/lib/shopify";
export const dynamic = "force-dynamic";
/** Shopify's required privacy messages. Superpi stores no buyer details from Shopify, so customer requests need no action; shop/redact removes the saved connection. */
export async function POST(req: Request) {
  const app = shopifyApp(), raw = await req.text();
  if (!app || !verifyShopifyWebhook(raw, req.headers.get("x-shopify-hmac-sha256"), app.secret)) return new Response("Bad signature", { status: 401 });
  if (req.headers.get("x-shopify-topic") === "shop/redact") {
    let shop = ""; try { shop = String(JSON.parse(raw)?.shop_domain ?? ""); } catch { /* nothing to remove */ }
    if (validShop(shop)) await db.connection.deleteMany({ where: { provider: "SHOPIFY", config: { path: ["shop"], equals: shop } } });
  }
  return new Response("ok");
}
