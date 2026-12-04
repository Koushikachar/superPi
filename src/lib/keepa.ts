import { callJson } from "./http";
/** Keepa: past Amazon.in prices. Each seller pays Keepa for their own key. */
const HOST = "https://api.keepa.com", NEW = 1, SALES = 3, RATING = 16, REVIEWS = 17;
export const keepaTime = (m: number) => (m + 21564000) * 60000; // Keepa counts minutes from 2011-01-01
export type History = { points: { t: number; price: number }[]; now: number | null; avg90: number | null; low: number | null; high: number | null; rating: number | null; reviews: number | null; drops30: number | null };
/** Prices are whole paise; -1 means "none on sale then". */
export function parseKeepa(j: any): History | null {
  const p = j?.products?.[0], s = p?.stats; if (!p || !s) return null;
  const money = (v: unknown) => (typeof v === "number" && v > 0 ? v / 100 : null), whole = (v: unknown) => (typeof v === "number" && v >= 0 ? v : null), csv: number[] = p.csv?.[NEW] ?? [], points: History["points"] = [];
  for (let i = 0; i + 1 < csv.length; i += 2) if (csv[i + 1] > 0) points.push({ t: keepaTime(csv[i]), price: csv[i + 1] / 100 });
  const cut = Date.now() - 365 * 864e5, r = whole(s.current?.[RATING]);
  return { points: points.filter((x) => x.t >= cut), now: money(s.current?.[NEW]), avg90: money(s.avg90?.[NEW]), low: money(s.min?.[NEW]?.[1]), high: money(s.max?.[NEW]?.[1]), rating: r ? r / 10 : null, reviews: whole(s.current?.[REVIEWS]), drops30: whole(s.salesRankDrops30) };
}
export type KeepaFacts = { title: string | null; brand: string | null; category: string | null; image: string | null; features: string[]; weight: number | null; monthly: number | null; referral: number | null; mrp: number | null; amazon: number | null; buyBox: number | null; lowest: number | null; avg30: number | null; avg90: number | null; sellers: number | null; rank: number | null };
/** Everything else Keepa knows about a product. Numbers are positions in Keepa's price lists: 0 Amazon itself, 1 lowest new, 3 sales rank, 4 MRP, 11 sellers, 18 buy box. */
export function keepaFacts(j: any): KeepaFacts | null {
  const p = j?.products?.[0]; if (!p) return null; const s = p.stats ?? {}, pos = (v: unknown) => (typeof v === "number" && v > 0 ? v : null), rs = (v: unknown) => { const n = pos(v); return n === null ? null : n / 100; }, str = (v: unknown) => (typeof v === "string" && v ? v.slice(0, 300) : null);
  const img = str(p.images?.[0]?.l ?? p.images?.[0]?.m), cats = (Array.isArray(p.categoryTree) ? p.categoryTree : []).map((c: any) => str(c?.name)).filter(Boolean);
  return { title: str(p.title), brand: str(p.brand), category: cats.length ? cats.join(" › ") : null, image: img && /^[\w.+%-]+$/.test(img) ? `https://m.media-amazon.com/images/I/${img}` : null, features: (Array.isArray(p.features) ? p.features : []).filter((x: unknown) => typeof x === "string").slice(0, 8), weight: pos(p.packageWeight), monthly: pos(p.monthlySold), referral: pos(p.referralFeePercentage),
    mrp: rs(s.current?.[4]), amazon: rs(s.current?.[0]), buyBox: rs(s.current?.[18]), lowest: rs(s.current?.[NEW]), avg30: rs(s.avg30?.[NEW]), avg90: rs(s.avg90?.[NEW]), sellers: pos(s.current?.[11]), rank: pos(s.current?.[SALES]) };
}
export async function keepaHistory(key: string, asin: string) {
  const j = await callJson("Keepa", `${HOST}/product?${new URLSearchParams({ key, domain: "10", asin, stats: "90", history: "1", rating: "1" })}`); // 10 = amazon.in
  if (j?.error) throw new Error("Keepa couldn't answer. Check your key and how many tokens are left");
  return { history: parseKeepa(j), facts: keepaFacts(j) };
}
export const pingKeepa = async (key: string) => { const j = await callJson("Keepa", `${HOST}/token?${new URLSearchParams({ key })}`); if (j?.error) throw new Error("Keepa rejected that key"); };
