import { describe, it, expect, vi, beforeEach } from "vitest";
const h = vi.hoisted(() => ({ order: null as any, deleted: [] as any[], updated: null as any, role: "OWNER" }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: (u: string) => { throw Object.assign(new Error("REDIRECT"), { url: u }); }, notFound: () => { throw new Error("NOTFOUND"); } }));
vi.mock("next/headers", () => ({ headers: async () => new Headers(), cookies: async () => ({ get: () => undefined }) }));
vi.mock("../src/lib/ctx", () => ({ ctx: async () => ({ role: h.role, orgId: "o1", user: { id: "u1" } }) }));
vi.mock("../src/lib/webhooks", () => ({ emitOrder: vi.fn(), emit: vi.fn(), EVENTS: [], EVENT_KEYS: [] }));
vi.mock("../src/lib/notify", () => ({ notifyLow: vi.fn() }));
vi.mock("../src/lib/db", () => { const db: any = {
  order: { findFirst: async ({ where }: any) => (h.order && where.orgId === h.order.orgId && where.id === h.order.id ? h.order : null), deleteMany: (a: any) => { h.deleted.push(["order", a.where]); return a; } },
  orderLine: { deleteMany: (a: any) => { h.deleted.push(["lines", a.where]); return a; } },
  warehouse: { findFirstOrThrow: async () => ({ id: "w1" }) }, kitComponent: { findMany: async () => [] }, product: { findMany: async () => [], updateMany: async (a: any) => { h.updated = a; return { count: 3 }; } },
  auditLog: { create: (a: any) => a } };
  db.$transaction = async (x: any) => (Array.isArray(x) ? x : x(db)); return { db }; });
import { addProduct, setGstRate } from "../src/app/actions";
const fd = (o: Record<string, string>) => { const f = new FormData(); Object.entries(o).forEach(([k, v]) => f.set(k, v)); return f; };
const go = async (f: () => Promise<unknown>) => { try { await f(); return ""; } catch (e: any) { return decodeURIComponent(e.url ?? e.message); } };
beforeEach(() => { h.order = { id: "x1", orgId: "o1", number: 7, status: "DRAFT", externalRef: null, backordered: false, lines: [] }; h.deleted = []; h.updated = null; h.role = "OWNER"; });
describe("changing GST on many products", () => {
  it("moves every product at one rate to a current rate, in this business only, never archived ones", async () => {
    expect(await go(() => setGstRate(fd({ from: "0", to: "18" })))).toMatch(/3 products now at 18%/); expect(h.updated).toEqual({ where: { orgId: "o1", archived: false, taxRate: 0 }, data: { taxRate: 18 } });
  });
  it("only moves to a current rate, and only staff who manage stock may do it", async () => {
    expect(await go(() => setGstRate(fd({ from: "0", to: "12" })))).toMatch(/0, 5, 18 or 40/); expect(await go(() => setGstRate(fd({ from: "18", to: "18" })))).toMatch(/different/);
    h.role = "ACCOUNTANT"; expect(await go(() => setGstRate(fd({ from: "0", to: "18" })))).toMatch(/permission/); expect(h.updated).toBeNull();
  });
});
describe("adding a product", () => {
  const base = { sku: "TEE-1", name: "Tee", price: "499", cost: "220", reorder: "0", opening: "0", taxRate: "18", unit: "pcs", tracking: "NONE" };
  it("needs an HSN code of 4, 6 or 8 digits", async () => { for (const hsn of ["", "61", "61AB", "1234567"]) expect(await go(() => addProduct(fd({ ...base, hsn }))), hsn).toMatch(/Enter the HSN code/); });
});
