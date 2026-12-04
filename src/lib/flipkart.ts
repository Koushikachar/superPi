import { callJson } from "./http"; import type { ChanOrder, Listing } from "./channels";
/** Flipkart Seller API v3 (seller.flipkart.com/api-docs). Read-only. */
const HOST = "https://api.flipkart.net";
export type Fk = { appId: string; appSecret: string };
const cache = new Map<string, { t: string; until: number }>();
async function access(k: Fk) {
  const key = `${k.appId}|${k.appSecret}`, hit = cache.get(key); if (hit && hit.until > Date.now()) return hit.t;
  const j = await callJson("Flipkart", `${HOST}/oauth-service/oauth/token?grant_type=client_credentials&scope=Seller_Api`, { headers: { Authorization: `Basic ${Buffer.from(`${k.appId}:${k.appSecret}`).toString("base64")}` } });
  if (!j?.access_token) throw new Error("Flipkart rejected the application ID or secret");
  if (cache.size > 500) cache.clear(); cache.set(key, { t: j.access_token, until: Date.now() + Math.min(Number(j.expires_in) || 3600, 86400) * 900 }); return j.access_token as string;
}
const call = async (k: Fk, url: string, body?: unknown) => callJson("Flipkart", url, { method: body ? "POST" : "GET", headers: { Authorization: `Bearer ${await access(k)}`, ...(body ? { "Content-Type": "application/json" } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
/** Flipkart sends the next page's address. Only an address on Flipkart's own API is followed, so the token can't be sent anywhere else. */
export function nextPage(u: unknown): string | null {
  if (typeof u !== "string" || !u) return null;
  try { const x = new URL(u, HOST); if (x.origin !== HOST) return null; if (!x.pathname.startsWith("/sellers/")) x.pathname = `/sellers${x.pathname}`; return x.href; } catch { return null; }
}
/** One Flipkart shipment = one order here, because a shipment is what you pack and send. */
export function parseShipments(j: any): ChanOrder[] {
  return (j?.shipments ?? []).filter((s: any) => s?.shipmentId && !s.hold).map((s: any) => { const items = (s.orderItems ?? []).filter((i: any) => !/cancel/i.test(String(i.status ?? ""))), id = String(items[0]?.orderId ?? s.shipmentId);
    return { ref: `flipkart:${s.shipmentId}`, label: id, customer: `Flipkart ${id}`, gstIncluded: true, currency: "INR", lines: items.map((i: any) => ({ sku: String(i.sku ?? "").trim(), qty: Number(i.quantity), price: typeof i.priceComponents?.sellingPrice === "number" ? i.priceComponents.sellingPrice : null })) }; });
}
export async function flipkartOrders(k: Fk): Promise<ChanOrder[]> {
  let j = await call(k, `${HOST}/sellers/v3/shipments/filter/`, { filter: { type: "preDispatch", states: ["APPROVED", "PACKED", "READY_TO_DISPATCH"] }, pagination: { pageSize: 20 }, sort: { field: "dispatchByDate", order: "asc" } });
  const out = parseShipments(j);
  for (let i = 0; i < 9 && j?.hasMore; i++) { const u = nextPage(j.nextPageUrl); if (!u) break; j = await call(k, u); out.push(...parseShipments(j)); }
  return out;
}
export function parseFkListings(j: any): Listing[] {
  return (j?.listingData ?? []).map((l: any) => ({ sku: String(l.sku ?? ""), name: String(l.product_name ?? l.sku ?? ""), price: Number(l.product_description?.ssp ?? l.product_description?.esp) || null, qty: null, status: l.status === "ACTIVE" ? "Live" : String(l.status ?? "unknown").toLowerCase(), image: l.product_image_url ?? null }));
}
export async function flipkartListings(k: Fk, page?: string) {
  const n = Math.max(0, Math.floor(Number(page) || 0)), j = await call(k, `${HOST}/sellers/listings/v3/product/search`, { batchNo: n, internalState: "ACTIVE" }), items = parseFkListings(j);
  return { items, next: items.length && (n + 1) * 20 < Number(j?.totalListingsCount ?? 0) ? String(n + 1) : null };
}
export const pingFlipkart = (k: Fk) => access(k);
