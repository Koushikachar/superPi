import { describe, it, expect } from "vitest";
import { parseKeepa, keepaFacts } from "../src/lib/keepa"; import { parseCatalog, parseOffers, IN } from "../src/lib/amazon"; import { marketValue } from "../src/lib/scout"; import { parseMeesho, matchSku } from "../src/lib/meesho"; import { channelOf, channelWhere } from "../src/lib/channels";
const at = (o: Record<number, unknown>) => { const a: unknown[] = []; for (const [k, v] of Object.entries(o)) a[+k] = v; return a; };
describe("every detail of one ASIN", () => {
  const j = { products: [{ title: "Bottle", brand: "X", categoryTree: [{ name: "Home" }, { name: "Bottles" }], images: [{ l: "71abc.jpg", m: "m.jpg" }], monthlySold: 900, packageWeight: 480, features: ["Steel", 5], referralFeePercentage: 9.5, stats: { current: at({ 0: 81900, 1: 74900, 3: 5821, 4: 149900, 11: 7, 18: 79900 }), avg30: at({ 1: 80000 }), avg90: at({ 1: 86500 }), min: [], max: [] } }] };
  it("reads Keepa's price, market and product facts", () => expect(keepaFacts(j)).toEqual({ title: "Bottle", brand: "X", category: "Home › Bottles", image: "https://m.media-amazon.com/images/I/71abc.jpg", features: ["Steel"], weight: 480, monthly: 900, referral: 9.5, mrp: 1499, amazon: 819, buyBox: 799, lowest: 749, avg30: 800, avg90: 865, sellers: 7, rank: 5821 }));
  it("leaves unknown facts empty and never trusts a picture path from outside", () => { const f = keepaFacts({ products: [{ images: [{ l: "../../evil/x.jpg" }], monthlySold: -1, stats: { current: [-1, -1] } }] })!; expect(f).toMatchObject({ image: null, monthly: null, mrp: null, amazon: null, lowest: null, weight: null, features: [], category: null }); expect(keepaFacts({ products: [] })).toBeNull(); });
  it("Amazon gives MRP, weight and features", () => {
    expect(parseOffers({ Summary: { ListPrice: { Amount: 1499 } } }).mrp).toBe(1499);
    expect(parseCatalog({ asin: "B1", summaries: [{ marketplaceId: IN, itemName: "T" }], attributes: { bullet_point: [{ value: "Steel" }, {}] }, dimensions: [{ marketplaceId: IN, package: { weight: { unit: "kilograms", value: 0.48 } } }] })).toMatchObject({ features: ["Steel"], weight: 480 });
    expect(parseCatalog({ asin: "B1" })).toMatchObject({ features: [], weight: null });
  });
  it("market value is the usual price, and says where it came from", () => {
    expect(marketValue({ avg90: 865, now: 799, past: [] })).toEqual({ value: 865, basis: "Average of the last 90 days" });
    expect(marketValue({ avg90: null, now: 799, past: [700, 800, 900, 800, 800] })).toEqual({ value: 800, basis: "Average of 5 saved prices" });
    expect(marketValue({ avg90: null, now: 799, past: [1] })).toEqual({ value: 799, basis: "Today's price. No past prices yet" });
    expect(marketValue({ avg90: null, now: null, past: [] }).value).toBeNull();
  });
  it("history still works", () => expect(parseKeepa(j)?.avg90).toBe(865));
});
describe("Meesho orders file", () => {
  const head = "Reason for Credit Entry,Sub Order No,Order Date,Customer State,Product Name,SKU,Size,Quantity,Supplier Listed Price (Incl. GST + Commission),Supplier Discounted Price (Incl GST and Commision),Packet Id";
  const row = (st: string, no: string, q = "1", p = "₹ 1,249.50") => `${st},${no},2026-12-01,Karnataka,"Tee, blue",TEE,M,${q},1300,"${p}",P1`;
  it("takes only orders still to be shipped", () => { const r = parseMeesho("﻿" + [head, row("PENDING", "11_1"), row("READY_TO_SHIP", "12_1"), row("DELIVERED", "13_1"), row("CANCELLED", "14_1"), ""].join("\r\n")); expect(r.error).toBeUndefined(); expect(r.ignored).toBe(2); expect(r.orders.map((o) => o.ref)).toEqual(["meesho:11_1", "meesho:12_1"]); expect(r.orders[0]).toEqual({ ref: "meesho:11_1", label: "11_1", customer: "Meesho 11_1", currency: "INR", gstIncluded: true, size: "M", lines: [{ sku: "TEE", qty: 1, price: 1249.5 }] }); });
  it("an order shown as cancelled anywhere in the file stays out", () => expect(parseMeesho([head, row("PENDING", "11_1"), row("CANCELLED", "11_1")].join("\n")).orders).toEqual([]));
  it("keeps two sub orders but never the same one twice", () => expect(parseMeesho([head, row("PENDING", "11_1"), row("PENDING", "11_1"), row("PENDING", "11_2")].join("\n")).orders).toHaveLength(2));
  it("a missing price or quantity is left for the importer to refuse, never made up", () => { const [a] = parseMeesho([head, row("PENDING", "1", "", "")].join("\n")).orders; expect(a.lines[0]).toMatchObject({ qty: 0, price: null }); });
  it("explains a wrong file", () => { expect(parseMeesho("a,b\n1,2").error).toMatch(/Sub Order No/); expect(parseMeesho("").error).toBeTruthy(); expect(parseMeesho("PK\u0003\u0004zip").error).toMatch(/CSV/); expect(parseMeesho("sub order no,sku,quantity\n1,a,1").error).toMatch(/status/i); expect(parseMeesho([head, ...Array.from({ length: 301 }, (_, i) => row("PENDING", String(i)))].join("\n")).error).toMatch(/300/); });
  it("matches SKU plus size before plain SKU", () => { expect(matchSku("TEE", "M", new Set(["TEE", "TEE-M"]))).toBe("TEE-M"); expect(matchSku("TEE", "M", new Set(["TEE"]))).toBe("TEE"); expect(matchSku("TEE", "Free Size", new Set())).toBe("TEE"); });
  it("is its own channel", () => { expect(channelOf("meesho:1")).toBe("meesho"); expect(channelWhere("meesho")).toEqual({ externalRef: { startsWith: "meesho:" } }); });
});
