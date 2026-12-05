import { db } from "./db"; import { decrypt, encrypt, encryptionReady } from "./secrets";
/** Real deletes, kept safe. A product is deleted only when nothing has happened to it but its opening stock (no sales, purchases, counts,
 *  kits, batches...). Anything else stays, so the stock history and GST records never lose a product: archive those instead.
 *  Like removing sample data, the product's opening-stock entries go with it; Undo puts every row back exactly as it was. */
export type ProductSnap = { products: any[]; balances: any[]; moves: any[] };
export async function deleteProducts(orgId: string, ids: string[], keepSnap = false): Promise<{ deleted: string[]; kept: string[]; snap: ProductSnap | null }> {
  const mine = (await db.product.findMany({ where: { orgId, id: { in: ids } } })) as any[], all = mine.map((p) => p.id);
  if (!all.length) return { deleted: [], kept: [], snap: null };
  const busy = new Set((await db.stockMovement.findMany({ where: { orgId, productId: { in: all }, NOT: { type: "OPENING" } }, select: { productId: true } })).map((m: any) => m.productId));
  const kept = all.filter((id) => busy.has(id)), deleted: string[] = [], snap: ProductSnap = { products: [], balances: [], moves: [] };
  const drop = async (list: string[]) => {
    const [balances, moves] = await Promise.all([db.stockBalance.findMany({ where: { orgId, productId: { in: list } } }), db.stockMovement.findMany({ where: { orgId, productId: { in: list }, type: "OPENING" } })]);
    await db.$transaction(async (tx) => { await tx.stockMovement.deleteMany({ where: { orgId, productId: { in: list }, type: "OPENING" } }); await tx.stockBalance.deleteMany({ where: { orgId, productId: { in: list } } }); await tx.product.deleteMany({ where: { orgId, id: { in: list } } }); });
    deleted.push(...list); if (keepSnap) { snap.products.push(...mine.filter((p) => list.includes(p.id))); snap.balances.push(...balances); snap.moves.push(...moves); }
  };
  const free = all.filter((id) => !busy.has(id)), fk = (e: any) => e?.code === "P2003";
  try { if (free.length) await drop(free); } // one go; if any product is still used somewhere (an order line, a kit...), retry one by one
  catch (e) { if (!fk(e)) throw e; for (const id of free) { try { await drop([id]); } catch (x) { if (!fk(x)) throw x; kept.push(id); } } }
  return { deleted, kept, snap: keepSnap && deleted.length ? snap : null };
}
export async function restoreProducts(s: ProductSnap) {
  await db.$transaction(async (tx) => { await tx.product.createMany({ data: s.products }); await tx.stockBalance.createMany({ data: s.balances }); await tx.stockMovement.createMany({ data: s.moves }); });
}
export type DraftSnap = { order: any; lines: any[] };
export async function deleteDraft(orgId: string, id: string): Promise<{ ok: true; snap: DraftSnap } | { ok: false; error: string }> {
  const o: any = await db.order.findFirst({ where: { id, orgId } }); if (!o) return { ok: false, error: "Order not found" };
  if (o.status !== "DRAFT") return { ok: false, error: "Only draft orders can be deleted. Cancel this one instead" };
  if (o.externalRef) return { ok: false, error: "Marketplace orders would come back on the next sync. Cancel this one instead" };
  const lines = await db.orderLine.findMany({ where: { orderId: o.id } });
  try { await db.$transaction(async (tx) => { await tx.orderLine.deleteMany({ where: { orderId: o.id } }); await tx.order.deleteMany({ where: { id: o.id, orgId, status: "DRAFT" } }); }); }
  catch { return { ok: false, error: "This order is linked to other records, so it can't be deleted. Cancel it instead" }; }
  return { ok: true, snap: { order: o, lines } };
}
/** Puts a deleted draft back. If its number was used meanwhile, it gets the next free one. */
export async function restoreDraft(orgId: string, s: DraftSnap): Promise<{ ok: true; number: number } | { ok: false; error: string }> {
  let number = s.order.number;
  for (let i = 0; i < 3; i++) {
    try { await db.$transaction(async (tx) => { await tx.order.create({ data: { ...s.order, orgId, number } }); await tx.orderLine.createMany({ data: s.lines }); }); return { ok: true, number }; }
    catch (e: any) { if (e?.code !== "P2002") break; number = ((await db.order.aggregate({ where: { orgId }, _max: { number: true } }))._max.number ?? 0) + 1; }
  }
  return { ok: false, error: "Couldn't bring the order back" };
}
/** Undo data travels through the browser, so it is sealed (AES-GCM: it can't be read or changed) and only opens for the same business and kind, for 15 minutes. */
export const sealUndo = (kind: string, orgId: string, data: unknown, at = Date.now()) => (encryptionReady() ? encrypt(JSON.stringify({ k: kind, o: orgId, t: at, d: data })) : "");
export function openUndo(token: string, kind: string, orgId: string): any {
  try { const j = JSON.parse(decrypt(String(token))); return j.k === kind && j.o === orgId && Date.now() - j.t < 15 * 60_000 && Date.now() >= j.t ? j.d : null; } catch { return null; }
}
