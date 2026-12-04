import { db } from "./db"; import { emitOrder } from "./webhooks"; import type { Prisma } from "@prisma/client";
/** Where an order came from is the prefix of Order.externalRef ("amazon:403-…"), so no extra column is needed. */
export const CHANNELS = { amazon: "Amazon", flipkart: "Flipkart", shopify: "Shopify", meesho: "Meesho" } as const;
export type ChannelKey = keyof typeof CHANNELS;
export const isChannel = (s: string): s is ChannelKey => Object.keys(CHANNELS).includes(s);
export function channelOf(ref: string | null | undefined): ChannelKey | "direct" | "api" { if (!ref) return "direct"; const p = ref.split(":")[0]; return ref.includes(":") && isChannel(p) ? p : "api"; }
export const channelName = (k: string) => (isChannel(k) ? CHANNELS[k] : k === "api" ? "API" : "Direct");
/** Orders-page filter for one channel. Unknown values mean "all". */
export function channelWhere(k?: string): Prisma.OrderWhereInput {
  if (k === "direct") return { externalRef: null };
  if (k === "api") return { externalRef: { not: null }, NOT: Object.keys(CHANNELS).map((c) => ({ externalRef: { startsWith: `${c}:` } })) };
  return k && isChannel(k) ? { externalRef: { startsWith: `${k}:` } } : {};
}
export type ChanOrder = { ref: string; label: string; customer: string; currency?: string | null; gstIncluded?: boolean; lines: { sku: string; qty: number; price: number | null }[] };
export type Listing = { sku: string; name: string; price: number | null; qty: number | null; status: string; image: string | null; asin?: string };
/** Superpi adds GST on the invoice, so a price that already includes GST is stored without it. Otherwise the buyer's invoice would charge GST twice. */
export const beforeGst = (price: number, taxRate: number) => Math.round((price / (1 + taxRate / 100)) * 100) / 100;
export type Skip = { label: string; why: string };
/** Why an order can't come in yet, or null when it can. Every line must match a product, so stock is never half-reserved. */
export function blockedBy(o: ChanOrder, known: Set<string>): string | null {
  if (!o.lines.length) return "It has no items to ship";
  if (o.currency && o.currency !== "INR") return `It is in ${o.currency}, not rupees`;
  const miss = [...new Set(o.lines.filter((l) => !known.has(l.sku)).map((l) => l.sku || "(blank SKU)"))];
  if (miss.length) return `No product here has SKU ${miss.slice(0, 3).join(", ")}${miss.length > 3 ? ` and ${miss.length - 3} more` : ""}`;
  if (o.lines.some((l) => !Number.isInteger(l.qty) || l.qty < 1)) return "The quantity isn't a whole number";
  if (o.lines.some((l) => l.price === null || !Number.isFinite(l.price) || l.price < 0)) return "The marketplace didn't send a price";
  return null;
}
/** Saves marketplace orders as DRAFT orders (drafts hold no stock until you confirm them). The unique (orgId, externalRef) rule makes re-syncing safe. */
export async function importOrders(orgId: string, orders: ChanOrder[]) {
  const refs = orders.map((o) => o.ref), skus = [...new Set(orders.flatMap((o) => o.lines.map((l) => l.sku)).filter(Boolean))];
  const [have, ps] = await Promise.all([db.order.findMany({ where: { orgId, externalRef: { in: refs } }, select: { externalRef: true } }), db.product.findMany({ where: { orgId, archived: false, sku: { in: skus } }, select: { id: true, sku: true, taxRate: true } })]);
  const done = new Set(have.map((x) => x.externalRef)), by = new Map(ps.map((p) => [p.sku, p])), known = new Set(by.keys()), skipped: Skip[] = []; let created = 0;
  for (const o of orders) {
    if (done.has(o.ref)) continue; done.add(o.ref);
    const why = blockedBy(o, known); if (why) { skipped.push({ label: o.label, why }); continue; }
    const lines = o.lines.map((l) => { const p = by.get(l.sku)!; return { productId: p.id, qty: l.qty, unitPrice: o.gstIncluded ? beforeGst(l.price!, p.taxRate) : l.price! }; });
    try {
      const ord = await db.$transaction(async (tx) => { const last = await tx.order.aggregate({ where: { orgId }, _max: { number: true } });
        return tx.order.create({ data: { orgId, number: (last._max.number ?? 0) + 1, customer: o.customer.slice(0, 120), externalRef: o.ref, total: Math.round(lines.reduce((t, l) => t + l.unitPrice * l.qty, 0) * 100) / 100, lines: { create: lines } } }); });
      created++; await emitOrder("order.created", orgId, ord.id);
    } catch (e: any) { if (e.code !== "P2002") throw e; } // someone else saved it (or took the order number) first; the next sync settles it
  }
  return { created, skipped };
}
/** Runs one channel's import and records the outcome on the connection. Never throws: the daily job must carry on to the next seller. */
export async function runSync(conn: { id: string; orgId: string; config: unknown }, get: () => Promise<ChanOrder[]>) {
  let created = 0, skipped: Skip[] = [], error: string | null = null;
  try { ({ created, skipped } = await importOrders(conn.orgId, await get())); } catch (e: any) { error = e?.code ? "Couldn't save the orders. Try again" : String(e?.message ?? e).slice(0, 200); }
  const config = { ...(conn.config as object), ...(error ? {} : { skipped: skipped.slice(0, 20) }) };
  await db.connection.updateMany({ where: { id: conn.id }, data: { lastSyncAt: new Date(), lastError: error, config } });
  return { created, skipped: skipped.length, error };
}
