import { describe, it, expect, vi, beforeEach } from "vitest"; import { randomBytes } from "crypto"; import { readFileSync } from "fs";
const h = vi.hoisted(() => ({ orders: [] as any[], products: [] as any[], conn: {} as any, role: "OWNER", op: true, saved: null as any }));
vi.mock("../src/lib/webhooks", () => ({ emitOrder: vi.fn() })); vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("../src/lib/ctx", () => ({ ctx: async () => ({ role: h.role, op: h.op, orgId: "o1", user: { id: "u1" } }) }));
vi.mock("../src/lib/db", () => { const db: any = {
  order: { findMany: async ({ where }: any) => h.orders.filter((o) => o.orgId === where.orgId && where.externalRef.in.includes(o.externalRef)), aggregate: async () => ({ _max: { number: h.orders.length } }),
    create: async ({ data }: any) => { if (h.orders.some((o) => o.orgId === data.orgId && o.externalRef === data.externalRef)) throw Object.assign(new Error(), { code: "P2002" }); h.orders.push({ ...data, id: "x" }); return { id: "x" }; } },
  product: { findMany: async ({ where }: any) => h.products.filter((p) => p.orgId === where.orgId && where.sku.in.includes(p.sku)) },
  connection: { updateMany: async ({ data }: any) => { h.conn = data; }, upsert: async (a: any) => { h.saved = a; } }, auditLog: { create: async () => ({}) } };
  db.$transaction = (f: any) => f(db); return { db }; });
import { blockedBy, channelOf, channelWhere, importOrders, runSync } from "../src/lib/channels"; import { parseBatch, parseCatalog, parseFees, parseListings, parseOffers, parseOrders, parseRestrictions, amazonCallback, IN } from "../src/lib/amazon"; import { nextPage, parseFkListings, parseShipments } from "../src/lib/flipkart"; import { keepaTime, parseKeepa } from "../src/lib/keepa"; import { maxCost, profitOf, readAsin, timing, verdict, weekly } from "../src/lib/scout"; import { parseShopify, parseShopifyListings } from "../src/lib/shopify"; import { callJson } from "../src/lib/http"; import { buildInvoice } from "../src/lib/gst"; import { connectChannel } from "../src/app/(app)/integrations/actions";
const INR = (amount: string) => ({ amount, currencyCode: "INR" });
const amzOrder = (id: string, over: any = {}) => ({ orderId: id, fulfillment: { fulfillmentStatus: "UNSHIPPED", fulfilledBy: "MERCHANT" }, proceeds: { grandTotal: INR("998.00") }, orderItems: [{ orderItemId: "1", quantityOrdered: 2, product: { sellerSku: "TEE", price: { unitPrice: INR("499.00") } } }], ...over });
beforeEach(() => { h.orders = []; h.products = [{ id: "p1", orgId: "o1", sku: "TEE", taxRate: 0 }]; h.conn = {}; h.role = "OWNER"; h.op = true; h.saved = null; });

describe("Amazon answers", () => {
  it("reads orders, and leaves out the ones Amazon ships (they don't use the seller's stock)", () => {
    const o = parseOrders({ orders: [amzOrder("403-1"), amzOrder("403-2", { fulfillment: { fulfilledBy: "AMAZON" } })] });
    expect(o).toEqual([{ ref: "amazon:403-1", label: "403-1", customer: "Amazon 403-1", gstIncluded: true, currency: "INR", lines: [{ sku: "TEE", qty: 2, price: 499 }] }]);
  });
  it("works the unit price out from the total when there is no unit price, and never invents one", () => {
    const line = (i: any) => parseOrders({ orders: [amzOrder("1", { orderItems: [{ quantityOrdered: 2, product: { sellerSku: "TEE" }, ...i }] })] })[0].lines[0].price;
    expect(line({ proceeds: { proceedsTotal: INR("300") } })).toBe(150); expect(line({})).toBeNull();
  });
  it("reads listings, offers, catalog, fees and permission", () => {
    expect(parseListings({ items: [{ sku: "TEE", summaries: [{ marketplaceId: IN, asin: "B000000001", itemName: "Tee", status: ["BUYABLE"], mainImage: { link: "https://m.media-amazon.com/a.jpg" } }], offers: [{ offerType: "B2C", price: INR("499") }], fulfillmentAvailability: [{ fulfillmentChannelCode: "DEFAULT", quantity: 7 }] }] })[0]).toMatchObject({ sku: "TEE", price: 499, qty: 7, status: "Live", asin: "B000000001" });
    const money = (n: number) => ({ CurrencyCode: "INR", Amount: n });
    expect(parseOffers({ Summary: { TotalOfferCount: 9, BuyBoxPrices: [{ condition: "New", LandedPrice: money(450) }], LowestPrices: [{ condition: "new", LandedPrice: money(440) }, { condition: "used", LandedPrice: money(100) }], NumberOfOffers: [{ condition: "new", OfferCount: 4 }, { condition: "used", OfferCount: 5 }], SalesRankings: [{ ProductCategoryId: "sub", Rank: 12 }, { ProductCategoryId: "top", Rank: 900 }] } })).toEqual({ mrp: null, price: 450, lowest: 440, sellers: 4, rank: 900 });
    expect(parseOffers(undefined)).toEqual({ mrp: null, price: null, lowest: null, sellers: null, rank: null });
    expect(parseCatalog({ asin: "B1", summaries: [{ marketplaceId: IN, itemName: "Tee", brand: "X" }], salesRanks: [{ marketplaceId: IN, displayGroupRanks: [{ title: "Clothing", rank: 900 }] }] })).toMatchObject({ title: "Tee", brand: "X", ranks: [{ title: "Clothing", rank: 900 }] });
    expect(parseFees({ payload: { FeesEstimateResult: { Status: "Success", FeesEstimate: { TotalFeesEstimate: money(80), FeeDetailList: [{ FeeType: "ReferralFee", FinalFee: money(50) }] } } } })).toEqual({ total: 80, parts: [{ name: "Referral Fee", amount: 50 }] });
    expect(parseFees({ payload: { FeesEstimateResult: { Status: "ClientError" } } })).toBeNull();
    expect([parseRestrictions({ restrictions: [] }), parseRestrictions({ restrictions: [{ reasons: [{ reasonCode: "APPROVAL_REQUIRED" }] }] }), parseRestrictions({ restrictions: [{ reasons: [{ reasonCode: "NOT_ELIGIBLE" }] }] }), parseRestrictions({})]).toEqual(["allowed", "approval", "blocked", null]);
    expect([...parseBatch({ responses: [{ status: { statusCode: 200 }, body: { payload: { ASIN: "B1", Summary: {} } } }, { status: { statusCode: 400 }, body: { payload: { ASIN: "B2" } } }] }).keys()]).toEqual(["B1"]);
  });
});
describe("Flipkart, Shopify and Keepa answers", () => {
  it("reads shipments, skipping held ones and cancelled items", () => {
    const it0 = (sku: string, status = "APPROVED") => ({ orderId: "OD1", sku, quantity: 1, status, priceComponents: { sellingPrice: 250 } });
    expect(parseShipments({ shipments: [{ shipmentId: "S1", hold: false, orderItems: [it0("TEE"), it0("CAP", "CANCELLED")] }, { shipmentId: "S2", hold: true, orderItems: [it0("TEE")] }] })).toEqual([{ ref: "flipkart:S1", label: "OD1", customer: "Flipkart OD1", gstIncluded: true, currency: "INR", lines: [{ sku: "TEE", qty: 1, price: 250 }] }]);
  });
  it("only follows a next page on Flipkart's own address", () => {
    expect(nextPage("/v3/shipments/filter?next_token=a")).toBe("https://api.flipkart.net/sellers/v3/shipments/filter?next_token=a"); expect(nextPage("https://api.flipkart.net/sellers/v3/x")).toBe("https://api.flipkart.net/sellers/v3/x");
    for (const u of ["https://evil.com/x", "//evil.com/x", "http://api.flipkart.net/x", "https://api.flipkart.net.evil.com/", "", null, 5]) expect(nextPage(u)).toBeNull();
  });
  it("reads Flipkart and Shopify listings and Shopify orders", () => {
    expect(parseFkListings({ listingData: [{ sku: "TEE", product_name: "Tee", status: "ACTIVE", product_description: { ssp: 250 } }] })[0]).toMatchObject({ sku: "TEE", price: 250, qty: null, status: "Live" });
    expect(parseShopifyListings({ data: { productVariants: { nodes: [{ sku: "TEE", title: "M", price: "300.00", inventoryQuantity: 3, product: { title: "Tee", status: "ACTIVE" } }], pageInfo: { hasNextPage: true, endCursor: "c" } } } })).toMatchObject({ items: [{ name: "Tee · M", price: 300, qty: 3 }], next: "c" }); expect(() => parseShopifyListings({ errors: [] })).toThrow(/read_products/);
    expect(parseShopify({ data: { orders: { nodes: [{ legacyResourceId: "9", name: "#9", currencyCode: "INR", lineItems: { nodes: [{ sku: " TEE ", currentQuantity: 1, discountedUnitPriceSet: { shopMoney: { amount: "10.50" } } }] } }] } } })[0]).toMatchObject({ ref: "shopify:9", lines: [{ sku: "TEE", qty: 1, price: 10.5 }] });
  });
  it("reads Keepa prices as paise and drops 'none on sale'", () => {
    const m = Math.floor(Date.now() / 60000) - 21564000 - 1440, cur: number[] = []; cur[1] = 49900; cur[16] = 43; cur[17] = 120; const avg: number[] = []; avg[1] = 55000; const min: any[] = []; min[1] = [m, 40000];
    expect(parseKeepa({ products: [{ csv: [null, [m, 49900, m + 60, -1]], stats: { current: cur, avg90: avg, min, max: [] } }] })).toMatchObject({ points: [{ price: 499 }], now: 499, avg90: 550, low: 400, high: null, rating: 4.3, reviews: 120 });
    expect(keepaTime(411180)).toBe(1318510800000); expect(parseKeepa({ products: [] })).toBeNull();
  });
});
describe("bringing orders in", () => {
  const o = (id = "1", lines = [{ sku: "TEE", qty: 2, price: 499 as number | null }]) => ({ ref: `amazon:${id}`, label: id, customer: "Amazon " + id, currency: "INR", lines });
  it("saves a draft once, however often it syncs", async () => {
    expect((await importOrders("o1", [o(), o()])).created).toBe(1); expect((await importOrders("o1", [o()])).created).toBe(0); expect(h.orders).toHaveLength(1); expect(h.orders[0]).toMatchObject({ total: 998, externalRef: "amazon:1" }); expect(h.orders[0].status).toBeUndefined(); // the database default is DRAFT
  });
  it("takes GST out of marketplace prices, so the invoice adds it back once and equals what the buyer paid", async () => {
    h.products = [{ id: "p1", orgId: "o1", sku: "TEE", taxRate: 18 }]; await importOrders("o1", [{ ...o("7", [{ sku: "TEE", qty: 1, price: 1180 }]), gstIncluded: true }]); const l = h.orders[0].lines.create[0]; expect(l.unitPrice).toBe(1000); expect(buildInvoice([{ name: "x", hsn: null, qty: 1, rate: l.unitPrice, taxRate: 18 }], true).total).toBe(1180);
  });
  it("never matches another business's product", async () => { h.products = [{ id: "p9", orgId: "other", sku: "TEE" }]; const r = await importOrders("o1", [o()]); expect(r.created).toBe(0); expect(r.skipped[0].why).toMatch(/No product here has SKU TEE/); });
  it("says why an order can't come in", () => {
    const k = new Set(["TEE"]); expect(blockedBy(o(), k)).toBeNull(); expect(blockedBy(o("1", [{ sku: "TEE", qty: 1, price: null }]), k)).toMatch(/price/); expect(blockedBy(o("1", [{ sku: "TEE", qty: 1.5, price: 1 }]), k)).toMatch(/whole/); expect(blockedBy(o("1", []), k)).toMatch(/no items/); expect(blockedBy({ ...o(), currency: "USD" }, k)).toMatch(/USD/); expect(blockedBy(o("1", [{ sku: "", qty: 1, price: 1 }]), k)).toMatch(/blank SKU/);
  });
  it("records a failure without throwing, and keeps the saved settings", async () => { const r = await runSync({ id: "c", orgId: "o1", config: { sellerId: "A" } }, async () => { throw new Error("Amazon refused access"); }); expect(r.error).toBe("Amazon refused access"); expect(h.conn).toMatchObject({ lastError: "Amazon refused access", config: { sellerId: "A" } }); });
  it("names the channel from the reference", () => { expect([null, "amazon:1", "flipkart:1", "shopify:1", "AMZ-123", "amazon", "other:1", "constructor:1"].map(channelOf)).toEqual(["direct", "amazon", "flipkart", "shopify", "api", "api", "api", "api"]); expect(channelWhere("amazon")).toEqual({ externalRef: { startsWith: "amazon:" } }); expect(channelWhere("nope")).toEqual({}); });
});
describe("connecting", () => {
  const fd = (o: Record<string, string>) => { const f = new FormData(); Object.entries(o).forEach(([k, v]) => f.set(k, v)); return f; }, good = { provider: "AMAZON", sellerId: "A1B2C3D4E5F6", clientId: "client-id-123", clientSecret: "secret-abc-123", refreshToken: "Atzr|refresh-token-1" };
  const answer = (status: number, body: any) => vi.fn(async () => new Response(JSON.stringify(body), { status }));
  it("refuses anyone but the owner before calling Amazon", async () => { h.role = "ACCOUNTANT"; const f = answer(200, {}); vi.stubGlobal("fetch", f); expect((await connectChannel({}, fd(good))).error).toMatch(/owner/); expect(f).not.toHaveBeenCalled(); });
  it("never takes another company's Amazon or Flipkart keys (Flipkart closes accounts for sharing them)", async () => { h.op = false; const f = answer(200, {}); vi.stubGlobal("fetch", f); vi.stubEnv("APP_ENC_KEY", randomBytes(32).toString("base64")); for (const p of ["AMAZON", "FLIPKART"]) expect((await connectChannel({}, fd({ ...good, provider: p, appId: "app-id-123", appSecret: "app-secret-1" }))).error).toMatch(/sharing keys/); expect(f).not.toHaveBeenCalled(); expect(h.saved).toBeNull(); vi.unstubAllEnvs(); vi.unstubAllGlobals(); });
  it("only goes back to Amazon's own confirm page", () => { expect(amazonCallback("https://amazon.com/apps/authorize/confirm/amzn1.x")?.host).toBe("amazon.com"); for (const u of ["https://evil.com/apps/authorize/confirm/x", "https://amazon.com.evil.com/apps/authorize/confirm/x", "http://amazon.com/apps/authorize/confirm/x", "https://amazon.com/gp/redirect?u=evil", "https://amazon.com@evil.com/apps/authorize/confirm/x", "", null]) expect(amazonCallback(u)).toBeNull(); });
  it("stores only encrypted keys, and only when they work", async () => {
    vi.stubEnv("APP_ENC_KEY", randomBytes(32).toString("base64")); vi.stubGlobal("fetch", answer(400, { error: "invalid_client" })); expect((await connectChannel({}, fd(good))).error).toMatch(/rejected the keys/); expect(h.saved).toBeNull();
    const calls: any[] = []; vi.stubGlobal("fetch", vi.fn(async (u: string, i: any) => { calls.push([String(u), i]); return new Response(JSON.stringify(String(u).includes("o2/token") ? { access_token: "tok", expires_in: 3600 } : { numberOfResults: 0, items: [] })); }));
    expect((await connectChannel({}, fd(good))).ok).toMatch(/connected/); expect(new URL(calls[1][0]).origin).toBe("https://sellingpartnerapi-eu.amazon.com"); expect(calls[1][1]).toMatchObject({ redirect: "error", headers: { "x-amz-access-token": "tok" } });
    const s = JSON.stringify(h.saved); for (const v of ["secret-abc-123", "refresh-token-1", "client-id-123"]) expect(s).not.toContain(v); vi.unstubAllGlobals(); vi.unstubAllEnvs();
  });
  it("error messages never carry the address, keys or the marketplace's reply", async () => { vi.stubGlobal("fetch", answer(500, { secret: "leak" })); await expect(callJson("Keepa", "https://api.keepa.com/product?key=TOPSECRET")).rejects.toThrow(/^Keepa answered HTTP 500$/); vi.unstubAllGlobals(); });
  it("one-click Amazon checks the owner, the state and the business", () => { const t = readFileSync("src/app/api/amazon/callback/route.ts", "utf8"); expect(t.indexOf('c.role !== "OWNER"')).toBeGreaterThan(0); expect(t).toMatch(/same\(state, q\.get\("state"\)/); expect(t).toMatch(/orgId !== c\.orgId/); expect(t.indexOf("orgId !== c.orgId")).toBeLessThan(t.indexOf("exchangeCode(code")); });
});
describe("research maths", () => {
  it("reads an ASIN or a link", () => { for (const s of ["b0abcd1234", " B0ABCD1234 ", "https://www.amazon.in/Some-Thing/dp/B0ABCD1234/ref=x?y=1", "https://amazon.in/gp/product/B0ABCD1234"]) expect(readAsin(s), s).toBe("B0ABCD1234"); expect(readAsin("817525766X")).toBe("817525766X"); for (const s of ["", "B0", "../../etc", "B0ABCD12345", null]) expect(readAsin(s), String(s)).toBeNull(); });
  it("profit takes GST, fees, shipping and cost off the price", () => { expect(profitOf({ price: 1180, cost: 500, fees: 200, ship: 100, gst: 18 })).toEqual({ tax: 180, profit: 200, margin: 20, roi: 40 }); const m = maxCost({ price: 1180, fees: 200, ship: 100, gst: 18 }, 20); expect(m).toBe(500); expect(profitOf({ price: 1180, cost: m, fees: 200, ship: 100, gst: 18 }).margin).toBe(20); expect(maxCost({ price: 10, fees: 200, ship: 0, gst: 18 })).toBe(0); });
  it("never guesses timing from a few prices", () => { expect(timing(null, []).key).toBe("unknown"); expect(timing(100, [100, 90]).key).toBe("unknown"); expect(timing(90, [100, 100, 100, 100, 100]).key).toBe("buy"); expect(timing(110, [100, 100, 100, 100, 100]).key).toBe("wait"); expect(timing(101, [], 100).key).toBe("normal"); });
  it("a product you can't sell is never 'worth buying'", () => { const x = { cost: 100, margin: 40, roi: 60, sellers: 3, rank: 500, permission: "allowed" as const, rating: 4.4 }; expect(verdict(x).key).toBe("good"); expect(verdict({ ...x, permission: "blocked" }).key).toBe("no"); expect(verdict({ ...x, permission: "approval" }).key).toBe("maybe"); expect(verdict({ ...x, margin: -2 }).key).toBe("no"); expect(verdict({ ...x, cost: null }).key).toBe("unknown"); expect(verdict({ ...x, sellers: 40 }).key).toBe("maybe"); });
  it("weekly carries the last known price forward", () => { const now = 1e12, w = 7 * 864e5, s = weekly([{ t: now - 2.5 * w, price: 10 }, { t: now - 0.5 * w, price: 20 }], now); expect(s.map((p) => p.price)).toEqual([10, 10, 20]); });
});
