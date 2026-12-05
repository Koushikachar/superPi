import { callJson } from "./http"; import type { ChanOrder, Listing } from "./channels";
/** Amazon Selling Partner API for amazon.in. Field names come from Amazon's published models (github.com/amzn/selling-partner-api-models).
 *  Read-only: nothing here changes a listing, price or stock. */
export const IN = "A21TJRUUN4KGV"; // marketplace id, India
const HOST = "https://sellingpartnerapi-eu.amazon.com"; // Amazon serves India from its Europe endpoint
const TOKEN = "https://api.amazon.com/auth/o2/token", UA = "Superpi/1.0 (Language=TypeScript; Platform=Node)";
export type AmzSecret = { refreshToken: string; clientId?: string; clientSecret?: string };
export type Amz = { sellerId: string; secret: AmzSecret };
/** The one-click button needs Superpi's own registered Amazon app. */
export const amazonApp = () => { const id = process.env.AMAZON_APP_ID, clientId = process.env.AMAZON_LWA_CLIENT_ID, clientSecret = process.env.AMAZON_LWA_CLIENT_SECRET; return id && clientId && clientSecret ? { id, clientId, clientSecret } : null; };
async function lwa(body: Record<string, string>) {
  const r = await fetch(TOKEN, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(body).toString(), signal: AbortSignal.timeout(15000), redirect: "error", cache: "no-store" }).catch(() => null);
  if (!r) throw new Error("Couldn't reach Amazon. Try again in a minute");
  if (!r.ok) throw new Error(r.status >= 500 || r.status === 429 ? `Amazon answered HTTP ${r.status}` : "Amazon rejected the keys. Check the client ID, client secret and refresh token");
  return (await r.json()) as { access_token?: string; refresh_token?: string; expires_in?: number };
}
const cache = new Map<string, { t: string; until: number }>();
async function access(s: AmzSecret) {
  const app = amazonApp(), clientId = s.clientId ?? app?.clientId, clientSecret = s.clientSecret ?? app?.clientSecret; if (!clientId || !clientSecret) throw new Error("Superpi's Amazon app isn't set up on the server");
  const key = `${clientId}|${clientSecret}|${s.refreshToken}`, hit = cache.get(key); if (hit && hit.until > Date.now()) return hit.t;
  const j = await lwa({ grant_type: "refresh_token", refresh_token: s.refreshToken, client_id: clientId, client_secret: clientSecret }); if (!j.access_token) throw new Error("Amazon didn't give an access token");
  if (cache.size > 500) cache.clear(); cache.set(key, { t: j.access_token, until: Date.now() + ((j.expires_in ?? 3600) - 120) * 1000 }); return j.access_token;
}
/** Amazon's own confirm page, or null for any other address (so this can't be used to send people elsewhere). */
export function amazonCallback(s: string | null): URL | null { try { const u = new URL(s ?? ""); return u.protocol === "https:" && ["amazon.com", "www.amazon.com", "sellercentral.amazon.com", "amazon.in", "www.amazon.in", "sellercentral.amazon.in"].includes(u.host) && u.pathname.startsWith("/apps/authorize/confirm/") ? u : null; } catch { return null; } }
/** Swaps the one-time code from the one-click flow for a lasting refresh token. */
export async function exchangeCode(code: string, redirectUri: string) {
  const a = amazonApp(); if (!a) throw new Error("Superpi's Amazon app isn't set up on the server");
  const j = await lwa({ grant_type: "authorization_code", code, redirect_uri: redirectUri, client_id: a.clientId, client_secret: a.clientSecret }); if (!j.refresh_token) throw new Error("Amazon didn't give a refresh token"); return j.refresh_token;
}
async function sp(a: Amz, path: string, q: Record<string, string> = {}, body?: unknown) {
  const qs = new URLSearchParams(q).toString();
  return callJson("Amazon", `${HOST}${path}${qs ? `?${qs}` : ""}`, { method: body ? "POST" : "GET", headers: { "x-amz-access-token": await access(a.secret), "User-Agent": UA, ...(body ? { "Content-Type": "application/json" } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
}
const num = (v: unknown) => { const n = typeof v === "number" ? v : typeof v === "string" && v.trim() ? Number(v) : NaN; return Number.isFinite(n) ? n : null; };
const seg = encodeURIComponent;

// ---- orders -----------------------------------------------------------------
/** Orders YOU ship. Orders Amazon ships (FBA) leave from Amazon's warehouse, so importing them would take stock you still have. Buyer names and addresses are never requested. */
export function parseOrders(j: any): ChanOrder[] {
  return (j?.orders ?? []).filter((o: any) => o?.orderId && o.fulfillment?.fulfilledBy !== "AMAZON").map((o: any) => ({
    ref: `amazon:${o.orderId}`, label: String(o.orderId), customer: `Amazon ${o.orderId}`, gstIncluded: true, currency: o.proceeds?.grandTotal?.currencyCode ?? o.orderItems?.[0]?.product?.price?.unitPrice?.currencyCode ?? null,
    lines: (o.orderItems ?? []).map((i: any) => { const qty = Number(i.quantityOrdered), total = num(i.proceeds?.proceedsTotal?.amount);
      return { sku: String(i.product?.sellerSku ?? "").trim(), qty, price: num(i.product?.price?.unitPrice?.amount) ?? (total !== null && qty > 0 ? Math.round((total / qty) * 100) / 100 : null) }; }) }));
}
export async function amazonOrders(a: Amz, days = 14): Promise<ChanOrder[]> {
  const base = { createdAfter: new Date(Date.now() - days * 864e5).toISOString(), marketplaceIds: IN, fulfillmentStatuses: "UNSHIPPED,PARTIALLY_SHIPPED", fulfilledBy: "MERCHANT", maxResultsPerPage: "100", includedData: "PROCEEDS,FULFILLMENT" }, out: ChanOrder[] = []; let next = "";
  for (let i = 0; i < 3; i++) { const j = await sp(a, "/orders/2026-01-01/orders", next ? { ...base, paginationToken: next } : base); out.push(...parseOrders(j)); next = j?.pagination?.nextToken ?? ""; if (!next) break; } // Amazon allows about one call every 3 minutes after a burst of 20
  return out;
}
// ---- listings ---------------------------------------------------------------
export function parseListings(j: any): Listing[] {
  return (j?.items ?? []).map((i: any) => { const s = (i.summaries ?? []).find((x: any) => x.marketplaceId === IN) ?? i.summaries?.[0] ?? {}, offer = (i.offers ?? []).find((x: any) => x.offerType === "B2C") ?? i.offers?.[0], own = (i.fulfillmentAvailability ?? []).filter((f: any) => typeof f.quantity === "number");
    return { sku: String(i.sku), name: String(s.itemName ?? i.sku), price: num(offer?.price?.amount), qty: own.length ? own.reduce((t: number, f: any) => t + f.quantity, 0) : null, status: (s.status ?? []).includes("BUYABLE") ? "Live" : "Not buyable", image: s.mainImage?.link ?? null, asin: s.asin }; });
}
export async function amazonListings(a: Amz, page?: string) {
  const j = await sp(a, `/listings/2021-08-01/items/${seg(a.sellerId)}`, { marketplaceIds: IN, includedData: "summaries,offers,fulfillmentAvailability", pageSize: "20", ...(page ? { pageToken: page } : {}) });
  return { items: parseListings(j), next: (j?.pagination?.nextToken as string) || null };
}
/** One cheap call that proves the keys, the seller ID and the permissions all work. */
export const pingAmazon = (a: Amz) => sp(a, `/listings/2021-08-01/items/${seg(a.sellerId)}`, { marketplaceIds: IN, pageSize: "1" });
// ---- research ---------------------------------------------------------------
export type Offers = { mrp: number | null; price: number | null; lowest: number | null; sellers: number | null; rank: number | null };
export function parseOffers(p: any): Offers {
  const s = p?.Summary ?? {}, isNew = (x: any) => String(x?.condition).toLowerCase() === "new", land = (x: any) => num(x?.LandedPrice?.Amount) ?? num(x?.ListingPrice?.Amount), real = (x: number | null): x is number => x !== null;
  const lows: number[] = (s.LowestPrices ?? []).filter(isNew).map(land).filter(real), ranks: number[] = (s.SalesRankings ?? []).map((r: any) => num(r?.Rank)).filter(real);
  const count = (s.NumberOfOffers ?? []).filter(isNew).reduce((t: number, x: any) => t + (num(x.OfferCount) ?? 0), 0);
  return { mrp: num(s.ListPrice?.Amount) || null, price: land((s.BuyBoxPrices ?? []).find(isNew)), lowest: lows.length ? Math.min(...lows) : null, sellers: s.NumberOfOffers ? count : num(s.TotalOfferCount), rank: ranks.length ? Math.max(...ranks) : null }; // a product is ranked in several categories; the largest number is normally the broadest one
}
export type Catalog = { title: string; brand: string | null; image: string | null; category: string | null; ranks: { title: string; rank: number }[]; features: string[]; weight: number | null };
const GRAMS: Record<string, number> = { grams: 1, kilograms: 1000, pounds: 453.59, ounces: 28.35 };
export function parseCatalog(j: any): Catalog {
  const at = (l: any[]) => (l ?? []).find((x: any) => x.marketplaceId === IN) ?? l?.[0] ?? {}, s = at(j?.summaries), im = at(j?.images).images ?? [], r = at(j?.salesRanks), dim = at(j?.dimensions), wt = dim.package?.weight ?? dim.item?.weight, g = (num(wt?.value) ?? 0) * (GRAMS[String(wt?.unit).toLowerCase()] ?? 0);
  return { title: String(s.itemName ?? j?.asin ?? ""), brand: s.brand ?? null, image: (im.find((x: any) => x.variant === "MAIN") ?? im[0])?.link ?? null, category: s.browseClassification?.displayName ?? s.websiteDisplayGroupName ?? null,
    ranks: [...(r.displayGroupRanks ?? []), ...(r.classificationRanks ?? [])].map((x: any) => ({ title: String(x.title), rank: Number(x.rank) })).filter((x) => x.rank > 0),
    features: (j?.attributes?.bullet_point ?? []).map((x: any) => x?.value).filter((x: unknown): x is string => typeof x === "string" && !!x).slice(0, 8), weight: g ? Math.round(g) : null };
}
export type Fees = { total: number; parts: { name: string; amount: number }[] };
export function parseFees(j: any): Fees | null {
  const r = j?.payload?.FeesEstimateResult, total = num(r?.FeesEstimate?.TotalFeesEstimate?.Amount); if (r?.Status !== "Success" || total === null) return null;
  return { total, parts: (r.FeesEstimate.FeeDetailList ?? []).map((f: any) => ({ name: String(f.FeeType).replace(/([a-z])([A-Z])/g, "$1 $2"), amount: num(f.FinalFee?.Amount) ?? 0 })).filter((f: { amount: number }) => f.amount !== 0) };
}
export type Permission = "allowed" | "approval" | "blocked" | null;
export function parseRestrictions(j: any): Permission {
  if (!Array.isArray(j?.restrictions)) return null; if (!j.restrictions.length) return "allowed";
  const codes: string[] = j.restrictions.flatMap((r: any) => (r.reasons ?? []).map((x: any) => x.reasonCode)); return codes.length && codes.every((c) => c === "APPROVAL_REQUIRED") ? "approval" : "blocked";
}
/** Everything Amazon will tell this seller about one ASIN. The catalog must answer; the rest are optional extras, and what failed is listed in `notes`. */
export async function lookupAsin(a: Amz, asin: string) {
  const cat = parseCatalog(await sp(a, `/catalog/2022-04-01/items/${seg(asin)}`, { marketplaceIds: IN, includedData: "summaries,images,salesRanks,attributes,dimensions" })), notes: string[] = [];
  const opt = async <T>(what: string, f: () => Promise<T>): Promise<T | null> => { try { return await f(); } catch (e: any) { notes.push(`${what}: ${e.message}`); return null; } };
  const [offers, permission] = await Promise.all([
    opt("Price", async () => parseOffers((await sp(a, `/products/pricing/v0/items/${seg(asin)}/offers`, { MarketplaceId: IN, ItemCondition: "New", CustomerType: "Consumer" }))?.payload)),
    opt("Permission to sell", async () => parseRestrictions(await sp(a, "/listings/2021-08-01/restrictions", { asin, sellerId: a.sellerId, marketplaceIds: IN, conditionType: "new_new" })))]);
  const price = offers?.price ?? offers?.lowest ?? null;
  const feeAt = (fba: boolean) => opt(fba ? "FBA fees" : "Fees", async () => parseFees(await sp(a, `/products/fees/v0/items/${seg(asin)}/feesEstimate`, {}, { FeesEstimateRequest: { MarketplaceId: IN, IsAmazonFulfilled: fba, PriceToEstimateFees: { ListingPrice: { CurrencyCode: "INR", Amount: price } }, Identifier: `${asin}-${fba ? "fba" : "self"}` } })));
  const self = price ? await feeAt(false) : null, fba = price ? await feeAt(true) : null;
  return { asin, ...cat, offers, permission, feesSelf: self, feesFba: fba, notes };
}
/** Today's price and rank for up to 20 ASINs in one call, for the daily watchlist. */
export function parseBatch(j: any): Map<string, Offers> { const m = new Map<string, Offers>(); for (const r of j?.responses ?? []) { const p = r?.body?.payload; if (p?.ASIN && (r.status?.statusCode ?? 200) < 300) m.set(p.ASIN, parseOffers(p)); } return m; }
export const amazonPrices = async (a: Amz, asins: string[]) => parseBatch(await sp(a, "/batches/products/pricing/v0/itemOffers", {}, { requests: asins.slice(0, 20).map((x) => ({ uri: `/products/pricing/v0/items/${x}/offers`, method: "GET", MarketplaceId: IN, ItemCondition: "New", CustomerType: "Consumer" })) }));
