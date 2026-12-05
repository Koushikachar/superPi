import { createHmac, timingSafeEqual } from "crypto";
import { db } from "./db"; import { decrypt, encrypt } from "./secrets"; import { callJson } from "./http"; import { runSync, type ChanOrder, type Listing } from "./channels";
/** Shopify GraphQL Admin API, read-only. Buyer names, emails and addresses are never requested. */
export const SCOPES = "read_orders,read_products,read_inventory"; // read_inventory: the stock shown on Shopify
/** Only real *.myshopify.com store names are accepted, so a connection can never point at another host. */
export const validShop = (s: string) => /^[a-z0-9][a-z0-9-]{0,60}\.myshopify\.com$/.test(s);
export const cleanShop = (s: unknown) => String(s ?? "").trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "");
/** The one-click button needs Superpi's own Shopify app. */
export const shopifyApp = () => { const id = process.env.SHOPIFY_CLIENT_ID, secret = process.env.SHOPIFY_CLIENT_SECRET; return id && secret ? { id, secret } : null; };
export const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
/** The signature on a request Shopify sends through the browser. Mirrors Shopify's own library: sorted query without hmac/signature, %20 for spaces, hex, at most 90 seconds old. */
export function verifyShopifyRequest(q: URLSearchParams, secret: string) {
  const rest = [...new Set(q.keys())].filter((k) => k !== "hmac" && k !== "signature").sort((a, b) => a.localeCompare(b));
  const msg = new URLSearchParams(rest.map((k) => [k, q.getAll(k).join(",")])).toString().replace(/\+/g, "%20");
  return Math.abs(Date.now() / 1000 - Number(q.get("timestamp"))) <= 90 && same(createHmac("sha256", secret).update(msg).digest("hex"), q.get("hmac") ?? "");
}
export const verifyShopifyWebhook = (raw: string, mac: string | null, secret: string) => same(createHmac("sha256", secret).update(raw).digest("base64"), mac ?? "");
// ---- tokens -----------------------------------------------------------------
type Pair = { access: string; refresh: string; expiresAt: number };
const AGAIN = "Shopify needs you to connect again. Press Connect with Shopify";
/** Asks Shopify for tokens: with a one-time code (connecting) or a refresh token (every hour after). */
export async function shopifyGrant(shop: string, extra: Record<string, string>): Promise<Pair & { scope: string }> {
  const app = shopifyApp(); if (!app || !validShop(shop)) throw new Error("Superpi's Shopify app isn't set up on the server");
  const r = await fetch(`https://${shop}/admin/oauth/access_token`, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" }, body: new URLSearchParams({ client_id: app.id, client_secret: app.secret, ...extra }).toString(), signal: AbortSignal.timeout(15000), redirect: "error", cache: "no-store" }).catch(() => null);
  if (!r) throw new Error("Couldn't reach Shopify. Try again in a minute"); if (r.status === 400 || r.status === 401) throw new Error(AGAIN); if (!r.ok) throw new Error(`Shopify answered HTTP ${r.status}`);
  const j: any = await r.json().catch(() => null); if (!j?.access_token || !j.refresh_token) throw new Error("Shopify didn't send tokens");
  return { access: j.access_token, refresh: j.refresh_token, expiresAt: Date.now() + (Number(j.expires_in) || 3600) * 1000, scope: String(j.scope ?? "") };
}
type Conn = { id: string; orgId: string; secretEnc: string; config: unknown };
const pairOf = (blob: string): Pair | string => { const s = decrypt(blob); return s.startsWith("{") ? (JSON.parse(s) as Pair) : s; };
const fresh = (p: Pair | string) => (typeof p === "string" ? p : p.expiresAt - Date.now() > 300_000 ? p.access : null);
/** A token that works now. A pasted token from an older custom app is used as it is. Each refresh replaces both tokens, so only the first request to save wins. */
export async function shopifyToken(c: Conn): Promise<string> {
  const p = pairOf(c.secretEnc), ready = fresh(p); if (ready) return ready;
  const latest = async () => { const row = await db.connection.findUnique({ where: { orgId_provider: { orgId: c.orgId, provider: "SHOPIFY" } } }); return row && row.secretEnc !== c.secretEnc ? fresh(pairOf(row.secretEnc)) : null; };
  let next: Pair;
  try { const { scope: _, ...got } = await shopifyGrant(String((c.config as any)?.shop ?? ""), { grant_type: "refresh_token", refresh_token: (p as Pair).refresh }); next = got; }
  catch (e) { const other = await latest(); if (other) return other; throw e; }
  const saved = await db.connection.updateMany({ where: { id: c.id, secretEnc: c.secretEnc }, data: { secretEnc: encrypt(JSON.stringify(next)) } });
  return saved.count ? next.access : (await latest()) ?? next.access;
}
// ---- data -------------------------------------------------------------------
async function gql(shop: string, token: string, query: string, variables: Record<string, unknown> = {}) {
  if (!validShop(shop)) throw new Error("Invalid store address");
  return callJson("Shopify", `https://${shop}/admin/api/${process.env.SHOPIFY_API_VERSION || "2026-10"}/graphql.json`, { method: "POST", headers: { "X-Shopify-Access-Token": token, "Content-Type": "application/json" }, body: JSON.stringify({ query, variables }) });
}
export async function pingShopify(shop: string, token: string) { const j = await gql(shop, token, "{ shop { name } }"); if (!j?.data?.shop) throw new Error("Shopify rejected the access token"); }
const LINES = 20;
export function parseShopify(j: any): ChanOrder[] {
  const v = j?.data?.orders; if (!v) throw new Error("Shopify didn't send orders. The app needs the read_orders permission, and Shopify's approval to read order data");
  return (v.nodes ?? []).filter(Boolean).map((o: any) => {
    const lines = (o.lineItems?.nodes ?? []).filter((l: any) => Number(l.currentQuantity) !== 0).map((l: any) => { const amount = l.discountedUnitPriceSet?.shopMoney?.amount; return { sku: String(l.sku ?? "").trim(), qty: Number(l.currentQuantity), price: amount == null ? null : Number(amount) }; });
    if (o.lineItems?.pageInfo?.hasNextPage) lines.push({ sku: `(more than ${LINES} items: add this order by hand)`, qty: 1, price: null }); // shortcut: very long orders aren't paged; page lineItems if sellers hit this
    return { ref: `shopify:${o.legacyResourceId}`, label: String(o.name ?? o.legacyResourceId), customer: `Shopify ${o.name}`, currency: o.currencyCode ?? null, gstIncluded: o.taxesIncluded === true, lines };
  });
}
const ORDERS = `query($after: String) { orders(first: 15, after: $after, query: "status:open", sortKey: CREATED_AT, reverse: true) { nodes { legacyResourceId name currencyCode taxesIncluded lineItems(first: ${LINES}) { nodes { sku currentQuantity discountedUnitPriceSet { shopMoney { amount } } } pageInfo { hasNextPage } } } pageInfo { hasNextPage endCursor } } }`;
async function shopifyOrders(shop: string, token: string) {
  const out: ChanOrder[] = []; let after: string | null = null;
  for (let i = 0; i < 4; i++) { const j: any = await gql(shop, token, ORDERS, { after }); out.push(...parseShopify(j)); const p = j.data.orders.pageInfo; if (!p?.hasNextPage) break; after = p.endCursor; } // small pages keep each query within Shopify's cost limit
  return out;
}
/** Imports open Shopify orders (newest 60) as DRAFT orders. An order is imported only if every line's SKU matches one of your products and it is in rupees. Safe to run repeatedly. */
export async function syncShopify(orgId: string) {
  const conn = await db.connection.findUnique({ where: { orgId_provider: { orgId, provider: "SHOPIFY" } } }); if (!conn) return { created: 0, skipped: 0, error: "Shopify isn't connected" };
  return runSync(conn, async () => shopifyOrders(String((conn.config as any)?.shop ?? ""), await shopifyToken(conn)));
}
export function parseShopifyListings(j: any): { items: Listing[]; next: string | null } {
  const v = j?.data?.productVariants; if (!v) throw new Error("Shopify didn't send products. The token needs the read_products permission");
  return { items: (v.nodes ?? []).map((n: any) => ({ sku: String(n.sku ?? ""), name: [n.product?.title, n.title === "Default Title" ? "" : n.title].filter(Boolean).join(" · "), price: Number(n.price) || null, qty: typeof n.inventoryQuantity === "number" ? n.inventoryQuantity : null, status: n.product?.status === "ACTIVE" ? "Live" : String(n.product?.status ?? "unknown").toLowerCase(), image: n.product?.featuredMedia?.preview?.image?.url ?? null })), next: v.pageInfo?.hasNextPage ? v.pageInfo.endCursor : null };
}
export async function shopifyListings(shop: string, token: string, page?: string) {
  return parseShopifyListings(await gql(shop, token, "query($after: String) { productVariants(first: 20, after: $after) { nodes { sku title price inventoryQuantity product { title status featuredMedia { preview { image { url } } } } } pageInfo { hasNextPage endCursor } } }", { after: page ?? null }));
}
