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
