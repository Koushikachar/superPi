import { db } from "./db"; import { decrypt } from "./secrets"; import { runSync, type ChannelKey, type Listing } from "./channels";
import { amazonListings, amazonOrders, amazonPrices, type Amz } from "./amazon"; import { flipkartListings, flipkartOrders, type Fk } from "./flipkart"; import { shopifyListings, shopifyToken, syncShopify } from "./shopify";
type Conn = { config: unknown; secretEnc: string };
export const amzOf = (c: Conn): Amz => ({ sellerId: String((c.config as any)?.sellerId ?? ""), secret: JSON.parse(decrypt(c.secretEnc)) });
export const fkOf = (c: Conn): Fk => JSON.parse(decrypt(c.secretEnc));
export const connOf = (orgId: string, provider: string) => db.connection.findUnique({ where: { orgId_provider: { orgId, provider } } });
export async function syncChannel(orgId: string, ch: ChannelKey): Promise<{ created: number; skipped: number; error: string | null }> {
  if (ch === "shopify") return syncShopify(orgId);
  const c = await connOf(orgId, ch.toUpperCase()); if (!c) return { created: 0, skipped: 0, error: "Not connected" };
  return runSync(c, async () => (ch === "amazon" ? amazonOrders(amzOf(c)) : flipkartOrders(fkOf(c))));
}
export async function listingsOf(orgId: string, ch: ChannelKey, page?: string): Promise<{ items: Listing[]; next: string | null } | null> {
  const c = await connOf(orgId, ch.toUpperCase()); if (!c) return null;
  return ch === "amazon" ? amazonListings(amzOf(c), page) : ch === "flipkart" ? flipkartListings(fkOf(c), page) : shopifyListings(String((c.config as any)?.shop ?? ""), await shopifyToken(c), page);
}
export const WATCH_MAX = 20; // one Amazon price call covers 20 products
/** Saves today's price for every product one seller watches. Prices older than 400 days are removed so the table stays small. */
export async function snapshot(orgId: string) {
  const c = await connOf(orgId, "AMAZON"), ws = c ? await db.watchedAsin.findMany({ where: { orgId }, take: WATCH_MAX, orderBy: { createdAt: "asc" } }) : []; if (!c || !ws.length) return 0;
  const got = await amazonPrices(amzOf(c), ws.map((w) => w.asin)), day = new Date(new Date().toISOString().slice(0, 10));
  const rows = ws.flatMap((w) => { const o = got.get(w.asin); return o ? [{ watchId: w.id, day, price: o.price ?? o.lowest, rank: o.rank, sellers: o.sellers }] : []; });
  await db.asinPrice.createMany({ data: rows, skipDuplicates: true });
  await db.asinPrice.deleteMany({ where: { watchId: { in: ws.map((w) => w.id) }, day: { lt: new Date(Date.now() - 400 * 864e5) } } });
  return rows.length;
}
/** The daily job: least recently synced first, and it stops starting new work when time is short (the rest go first tomorrow). */
export async function dailyChannels(deadline: number) {
  const out = { synced: 0, imported: 0, failed: 0, prices: 0, left: 0 };
  const all = await db.connection.findMany({ where: { provider: { in: ["SHOPIFY", "AMAZON", "FLIPKART"] }, org: { suspended: false } }, orderBy: { lastSyncAt: { sort: "asc", nulls: "first" } }, take: 200, select: { orgId: true, provider: true } });
  for (const [i, c] of all.entries()) {
    if (Date.now() > deadline) { out.left = all.length - i; break; }
    await db.connection.updateMany({ where: { orgId: c.orgId, provider: c.provider }, data: { lastSyncAt: new Date(), lastError: "The last sync didn't finish" } }); // cleared when it does; until then this seller goes to the back of the queue, so one slow shop can't block the rest
    const r = await syncChannel(c.orgId, c.provider.toLowerCase() as ChannelKey).catch(() => ({ created: 0, error: "failed" })); out.synced++; out.imported += r.created; if (r.error) out.failed++;
    if (c.provider === "AMAZON") out.prices += await snapshot(c.orgId).catch(() => 0);
  }
  return out;
}
