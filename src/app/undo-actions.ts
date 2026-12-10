"use server";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db"; import { ctx } from "@/lib/ctx"; import { deleteDraft, deleteProducts, openUndo, restoreDraft, restoreProducts, sealUndo, type DraftSnap, type ProductSnap } from "@/lib/purge";
/** Deletes that answer with a message and an Undo token instead of redirecting, so the page can show an Undo toast. */
export type Del = { ok: boolean; error?: string; msg?: string; token?: string };
const STOCK = ["OWNER", "INVENTORY_MANAGER"], SALES = ["OWNER", "INVENTORY_MANAGER", "ORDER_STAFF"];
const who = async (roles: string[]) => { const c = await ctx(); return roles.includes(c.role) ? c : null; };
const NO = { ok: false, error: "You don't have permission for this action" };
const refresh = () => { revalidatePath("/products"); revalidatePath("/orders"); revalidatePath("/inventory"); revalidatePath("/dashboard"); };

export async function deleteProductQuick(id: string): Promise<Del> {
  const c = await who(STOCK); if (!c) return NO;
  const r = await deleteProducts(c.orgId, [String(id)], true);
  if (!r.deleted.length) return { ok: false, error: r.kept.length ? "This product has history (orders, purchases, stock changes or kits), so it can't be deleted. Archive it instead" : "Product not found" };
  await db.auditLog.create({ data: { orgId: c.orgId, actorId: c.user.id, action: "product.deleted", detail: { sku: r.snap!.products[0].sku } } }); refresh();
  return { ok: true, msg: `${r.snap!.products[0].name} deleted`, token: sealUndo("product", c.orgId, r.snap) };
}
export async function undoProductDelete(token: string): Promise<Del> {
  const c = await who(STOCK); if (!c) return NO; const s = openUndo(token, "product", c.orgId) as ProductSnap | null; if (!s) return { ok: false, error: "Undo has expired" };
  try { await restoreProducts(s); } catch (e: any) { return { ok: false, error: e?.code === "P2002" ? "A product with the same SKU was added since, so this one can't come back" : "Couldn't restore it" }; }
  await db.auditLog.create({ data: { orgId: c.orgId, actorId: c.user.id, action: "product.restored", detail: { count: s.products.length } } }); refresh(); return { ok: true };
}
/** A draft holds no stock and has no invoice, so deleting it changes nothing else. Marketplace drafts would come back on the next sync, so those are cancelled instead. */
export async function deleteDraftQuick(id: string): Promise<Del> {
  const c = await who(SALES); if (!c) return NO;
  const r = await deleteDraft(c.orgId, String(id)); if (!r.ok) return { ok: false, error: r.error };
  await db.auditLog.create({ data: { orgId: c.orgId, actorId: c.user.id, action: "order.deleted", detail: { order: r.snap.order.number } } }); refresh();
  return { ok: true, msg: `Draft order #${r.snap.order.number} deleted`, token: sealUndo("order", c.orgId, r.snap) };
}
export async function undoOrderDelete(token: string): Promise<Del> {
  const c = await who(SALES); if (!c) return NO; const s = openUndo(token, "order", c.orgId) as DraftSnap | null; if (!s) return { ok: false, error: "Undo has expired" };
  const r = await restoreDraft(c.orgId, s); if (!r.ok) return { ok: false, error: r.error };
  await db.auditLog.create({ data: { orgId: c.orgId, actorId: c.user.id, action: "order.restored", detail: { order: r.number } } }); refresh();
  return { ok: true, msg: r.number === s.order.number ? `Order #${r.number} is back` : `Order is back as #${r.number}` };
}

// ---- many at once -----------------------------------------------------------
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
/** Undo data rides in the browser; very large deletes (thousands of products, or many pictures) are done without Undo. */
const sealIfSmall = (kind: string, orgId: string, data: unknown) => (JSON.stringify(data).length < 1_500_000 ? sealUndo(kind, orgId, data) : undefined);
export async function deleteProductsBulk(ids: string[], all = false): Promise<Del> {
  const c = await who(STOCK); if (!c) return NO;
  const list = all ? (await db.product.findMany({ where: { orgId: c.orgId, archived: false }, select: { id: true }, take: 5000 })).map((p: { id: string }) => p.id) : [...new Set((Array.isArray(ids) ? ids : []).map(String))].slice(0, 500);
  if (!list.length) return { ok: false, error: all ? "There are no products to delete" : "Tick the products you want to delete" };
  const r = await deleteProducts(c.orgId, list, true), k = r.kept.length;
  if (!r.deleted.length) return { ok: false, error: r.kept.length ? "None of these can be deleted: they have orders, purchases or stock changes. Archive them instead" : "Those products weren't found. Refresh the page" };
  await db.auditLog.create({ data: { orgId: c.orgId, actorId: c.user.id, action: "products.deleted", detail: { count: r.deleted.length, kept: k, all } } }); refresh();
  const token = sealIfSmall("product", c.orgId, r.snap);
  return { ok: true, token, msg: `${plural(r.deleted.length, "product", "products")} deleted.${k ? ` ${k} kept because ${k === 1 ? "it has" : "they have"} orders, purchases or stock changes; archive ${k === 1 ? "it" : "them"} instead.` : ""}${token ? "" : " Too many to undo."}` };
}
// shortcut: Delete all takes 200 drafts per press so one request stays inside the server time limit; batch the deletes if shops keep more drafts
export async function deleteDraftsBulk(ids: string[], all = false): Promise<Del> {
  const c = await who(SALES); if (!c) return NO;
  const list = all ? (await db.order.findMany({ where: { orgId: c.orgId, status: "DRAFT", externalRef: null }, select: { id: true }, take: 200 })).map((o: { id: string }) => o.id) : [...new Set((Array.isArray(ids) ? ids : []).map(String))].slice(0, 500);
  if (!list.length) return { ok: false, error: all ? "There are no draft orders to delete" : "Tick the orders you want to delete" };
  const snaps: DraftSnap[] = []; let skipped = 0;
  for (const id of list) { const r = await deleteDraft(c.orgId, id); if (r.ok) snaps.push(r.snap); else skipped++; }
  if (!snaps.length) return { ok: false, error: "None of these can be deleted. Only draft orders made here can be; cancel the others" };
  await db.auditLog.create({ data: { orgId: c.orgId, actorId: c.user.id, action: "orders.deleted", detail: { orders: snaps.map((s) => s.order.number).slice(0, 200), count: snaps.length } } }); refresh();
  const token = sealIfSmall("orders", c.orgId, snaps);
  return { ok: true, token, msg: `${plural(snaps.length, "draft order", "draft orders")} deleted.${skipped ? ` ${skipped} skipped: only drafts made here can be deleted.` : ""}${all && list.length === 200 ? " Press Delete all again for the rest." : ""}${token ? "" : " Too many to undo."}` };
}
export async function undoDraftsBulk(token: string): Promise<Del> {
  const c = await who(SALES); if (!c) return NO; const s = openUndo(token, "orders", c.orgId) as DraftSnap[] | null; if (!s) return { ok: false, error: "Undo has expired" };
  let n = 0; for (const x of s) if ((await restoreDraft(c.orgId, x)).ok) n++;
  await db.auditLog.create({ data: { orgId: c.orgId, actorId: c.user.id, action: "orders.restored", detail: { count: n } } }); refresh();
  return n ? { ok: true, msg: `${plural(n, "order is", "orders are")} back${n < s.length ? `; ${s.length - n} couldn't come back` : ""}` } : { ok: false, error: "Couldn't bring the orders back" };
}
