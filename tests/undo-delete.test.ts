import { describe, it, expect, vi, beforeEach } from "vitest"; import { randomBytes } from "crypto";
const h = vi.hoisted(() => ({ products: [] as any[], balances: [] as any[], moves: [] as any[], orders: [] as any[], lines: [] as any[], fkFor: new Set<string>(), role: "OWNER", audit: [] as any[] }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: (u: string) => { throw Object.assign(new Error("REDIRECT"), { url: u }); } }));
vi.mock("../src/lib/ctx", () => ({ ctx: async () => ({ role: h.role, orgId: "o1", user: { id: "u1" } }) }));
vi.mock("../src/lib/db", () => {
  const ids = (w: any) => (w?.id?.in ?? (w?.id ? [w.id] : null)), pin = (w: any) => w?.productId?.in;
  const db: any = {
    product: { findMany: async ({ where }: any) => h.products.filter((p) => p.orgId === where.orgId && (!ids(where) || ids(where).includes(p.id))),
      deleteMany: async ({ where }: any) => { const gone = ids(where).filter((id: string) => h.fkFor.has(id)); if (gone.length) throw Object.assign(new Error("fk"), { code: "P2003" }); const n = h.products.length; h.products = h.products.filter((p) => !(p.orgId === where.orgId && ids(where).includes(p.id))); return { count: n - h.products.length }; },
      createMany: async ({ data }: any) => { for (const d of data) { if (h.products.some((p) => p.orgId === d.orgId && p.sku === d.sku)) throw Object.assign(new Error("dup"), { code: "P2002" }); h.products.push(d); } } },
    stockBalance: { findMany: async ({ where }: any) => h.balances.filter((b) => pin(where).includes(b.productId)), deleteMany: async ({ where }: any) => { h.balances = h.balances.filter((b) => !pin(where).includes(b.productId)); }, createMany: async ({ data }: any) => { h.balances.push(...data); } },
    stockMovement: { findMany: async ({ where }: any) => h.moves.filter((m) => m.orgId === where.orgId && pin(where).includes(m.productId) && (where.type ? m.type === where.type : where.NOT ? m.type !== where.NOT.type : true)),
      deleteMany: async ({ where }: any) => { h.moves = h.moves.filter((m) => !(pin(where).includes(m.productId) && m.type === where.type)); }, createMany: async ({ data }: any) => { h.moves.push(...data); } },
    order: { findMany: async ({ where }: any) => h.orders.filter((o) => o.orgId === where.orgId && o.status === where.status && o.externalRef === where.externalRef && (!where.id || where.id.in.includes(o.id))), findFirst: async ({ where }: any) => h.orders.find((o) => o.id === where.id && o.orgId === where.orgId) ?? null, deleteMany: async ({ where }: any) => { h.orders = h.orders.filter((o) => !(o.id === where.id && o.orgId === where.orgId && o.status === where.status)); },
      create: async ({ data }: any) => { if (h.orders.some((o) => o.orgId === data.orgId && o.number === data.number)) throw Object.assign(new Error("dup"), { code: "P2002" }); h.orders.push(data); }, aggregate: async () => ({ _max: { number: Math.max(0, ...h.orders.map((o) => o.number)) } }) },
    orderLine: { findMany: async ({ where }: any) => h.lines.filter((l) => l.orderId === where.orderId), deleteMany: async ({ where }: any) => { h.lines = h.lines.filter((l) => l.orderId !== where.orderId); }, createMany: async ({ data }: any) => { h.lines.push(...data); } },
    auditLog: { create: async (a: any) => { h.audit.push(a.data); return { id: "a1" }; }, findFirst: async ({ where }: any) => h.audit.find((x) => x.orgId === where.orgId && x.action === where.action) ? { id: "a1", detail: h.audit.find((x) => x.action === where.action).detail } : null } };
  db.$transaction = async (f: any) => (Array.isArray(f) ? Promise.all(f) : f(db)); return { db };
});
import { deleteProducts, sealUndo, openUndo } from "../src/lib/purge";
import { deleteProductQuick, undoProductDelete, deleteDraftQuick, undoOrderDelete, deleteProductsBulk, deleteDraftsBulk, undoDraftsBulk } from "../src/app/undo-actions"; import { deleteImport } from "../src/app/(app)/products/import/actions";
const P = (id: string, sku: string) => ({ id, orgId: "o1", sku, name: sku, price: "10.00", unitCost: "5.00", taxRate: 18, createdAt: new Date().toISOString() });
beforeEach(() => {
  vi.stubEnv("APP_ENC_KEY", randomBytes(32).toString("base64"));
  h.products = [P("p1", "NEW"), P("p2", "SOLD"), P("p3", "IN-KIT"), { ...P("x1", "THEIRS"), orgId: "other" }]; h.fkFor = new Set(["p3"]); h.role = "OWNER"; h.audit = [];
  h.balances = [{ id: "b1", orgId: "o1", productId: "p1", warehouseId: "w1", sellable: 5 }, { id: "b2", orgId: "o1", productId: "p2", warehouseId: "w1", sellable: 1 }];
  h.moves = [{ id: "m1", orgId: "o1", productId: "p1", type: "OPENING", qty: 5 }, { id: "m2", orgId: "o1", productId: "p2", type: "OPENING", qty: 2 }, { id: "m3", orgId: "o1", productId: "p2", type: "DISPATCH", qty: -1 }];
  h.orders = [{ id: "d1", orgId: "o1", number: 7, status: "DRAFT", externalRef: null, customer: "Asha" }, { id: "c1", orgId: "o1", number: 8, status: "CONFIRMED", externalRef: null }, { id: "m1", orgId: "o1", number: 9, status: "DRAFT", externalRef: "amazon:1" }];
  h.lines = [{ id: "l1", orderId: "d1", productId: "p1", qty: 2, unitPrice: "10.00" }];
});
describe("deleting products", () => {
  it("deletes only products with nothing but opening stock, in this business only", async () => {
    const r = await deleteProducts("o1", ["p1", "p2", "p3", "x1"]);
    expect(r.deleted).toEqual(["p1"]); expect(r.kept.sort()).toEqual(["p2", "p3"]);
    expect(h.products.map((p) => p.id).sort()).toEqual(["p2", "p3", "x1"]); expect(h.balances.map((b) => b.productId)).toEqual(["p2"]); expect(h.moves.map((m) => m.id)).toEqual(["m2", "m3"]);
  });
  it("undo brings the product, its stock and its opening entry back", async () => {
    const r = await deleteProductQuick("p1"); expect(r).toMatchObject({ ok: true }); expect(h.products.some((p) => p.id === "p1")).toBe(false);
    expect(await undoProductDelete(r.token!)).toEqual({ ok: true }); expect(h.products.some((p) => p.id === "p1")).toBe(true); expect(h.balances.some((b) => b.id === "b1")).toBe(true); expect(h.moves.some((m) => m.id === "m1")).toBe(true);
  });
  it("says why a used product can't be deleted, and who may delete", async () => {
    expect((await deleteProductQuick("p2")).error).toMatch(/history.*Archive/); h.role = "ACCOUNTANT"; expect((await deleteProductQuick("p1")).error).toMatch(/permission/); expect(h.products).toHaveLength(4);
  });
  it("won't restore over a product added with the same SKU since", async () => { const r = await deleteProductQuick("p1"); h.products.push(P("p9", "NEW")); expect((await undoProductDelete(r.token!)).error).toMatch(/same SKU/); });
});
describe("undo tokens", () => {
  it("only open for the same business, the same kind, and within 15 minutes", () => {
    const t = sealUndo("order", "o1", { a: 1 }); expect(openUndo(t, "order", "o1")).toEqual({ a: 1 });
    expect(openUndo(t, "order", "o2")).toBeNull(); expect(openUndo(t, "product", "o1")).toBeNull(); expect(openUndo(t.slice(0, -4) + "AAAA", "order", "o1")).toBeNull(); expect(openUndo("junk", "order", "o1")).toBeNull();
    const old = sealUndo("order", "o1", { a: 1 }, Date.now() - 16 * 60_000); expect(openUndo(old, "order", "o1")).toBeNull();
  });
});
describe("deleting a draft order", () => {
  it("deletes the draft and undo puts it back with its lines and number", async () => {
    const r = await deleteDraftQuick("d1"); expect(r.ok).toBe(true); expect(h.orders.map((o) => o.id)).not.toContain("d1"); expect(h.lines).toEqual([]);
    expect(await undoOrderDelete(r.token!)).toMatchObject({ ok: true }); expect(h.orders.find((o) => o.id === "d1")).toMatchObject({ number: 7, status: "DRAFT" }); expect(h.lines).toHaveLength(1);
  });
  it("gives the restored draft a new number if #7 was taken meanwhile", async () => { const r = await deleteDraftQuick("d1"); h.orders.push({ id: "n1", orgId: "o1", number: 7, status: "DRAFT" }); expect((await undoOrderDelete(r.token!)).msg).toMatch(/#10/); });
  it("refuses confirmed orders, marketplace drafts and other businesses", async () => {
    expect((await deleteDraftQuick("c1")).error).toMatch(/Only draft/); expect((await deleteDraftQuick("m1")).error).toMatch(/next sync/); expect((await deleteDraftQuick("zz")).error).toMatch(/not found/); expect(h.orders).toHaveLength(3);
  });
});
describe("deleting a CSV import", () => {
  const fd = (id: string) => { const f = new FormData(); f.set("id", id); return f; }, go = async (f: () => Promise<unknown>) => { try { await f(); return ""; } catch (e: any) { return decodeURIComponent(e.url ?? e.message); } };
  it("deletes the products it made that are still unused, and keeps the rest", async () => {
    h.audit.push({ orgId: "o1", action: "products.imported", detail: { ids: ["p1", "p2"] } });
    expect(await go(() => deleteImport(fd("a1")))).toMatch(/1 imported product deleted\. 1 kept/); expect(h.products.map((p) => p.id).sort()).toEqual(["p2", "p3", "x1"]);
  });
  it("only for this business's imports, and only for staff who manage stock", async () => {
    h.audit.push({ orgId: "other", action: "products.imported", detail: { ids: ["p1"] } }); expect(await go(() => deleteImport(fd("a1")))).toMatch(/can't be found/);
    h.role = "ORDER_STAFF"; expect(await go(() => deleteImport(fd("a1")))).toMatch(/permission/); expect(h.products).toHaveLength(4);
  });
});
describe("deleting many at once", () => {
  it("deletes the ticked products, keeps used ones, and one Undo brings them all back", async () => {
    h.products.push(P("p4", "NEW-2")); const r = await deleteProductsBulk(["p1", "p2", "p4", "x1"]);
    expect(r).toMatchObject({ ok: true, msg: "2 products deleted. 1 kept because it has orders, purchases or stock changes; archive it instead." });
    expect(h.products.map((p) => p.id).sort()).toEqual(["p2", "p3", "x1"]);
    expect(await undoProductDelete(r.token!)).toEqual({ ok: true }); expect(h.products.map((p) => p.id).sort()).toEqual(["p1", "p2", "p3", "p4", "x1"]);
  });
  it("Delete all takes every product in this business only", async () => { const r = await deleteProductsBulk([], true); expect(r.msg).toMatch(/^1 product deleted\. 2 kept/); expect(h.products.map((p) => p.id).sort()).toEqual(["p2", "p3", "x1"]); });
  it("says so when nothing could be deleted, and checks permission", async () => {
    expect((await deleteProductsBulk(["p2"])).error).toMatch(/None of these.*archive/i); expect((await deleteProductsBulk([])).error).toMatch(/Tick/);
    h.role = "ORDER_STAFF"; expect((await deleteProductsBulk(["p1"])).error).toMatch(/permission/); expect(h.products).toHaveLength(4);
  });
  it("deletes ticked drafts or all drafts, skipping confirmed and marketplace orders, and undoes them together", async () => {
    h.orders.push({ id: "d2", orgId: "o1", number: 10, status: "DRAFT", externalRef: null });
    const r = await deleteDraftsBulk(["d1", "d2", "c1", "m1"]); expect(r.msg).toBe("2 draft orders deleted. 2 skipped: only drafts made here can be deleted.");
    expect(h.orders.map((o) => o.id).sort()).toEqual(["c1", "m1"]); expect((await undoDraftsBulk(r.token!)).msg).toBe("2 orders are back");
    expect(h.orders.map((o) => o.id).sort()).toEqual(["c1", "d1", "d2", "m1"]);
    const all = await deleteDraftsBulk([], true); expect(all.msg).toMatch(/^2 draft orders deleted/); expect(h.orders.map((o) => o.id).sort()).toEqual(["c1", "m1"]);
  });
});
