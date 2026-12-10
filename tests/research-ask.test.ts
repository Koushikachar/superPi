import { describe, it, expect } from "vitest"; import { searchWords, shopFacts } from "../src/lib/research-ask";
describe("research search", () => {
  it("looks up the meaningful words only", () => { expect(searchWords("Should I sell STEEL water bottles in summer?")).toEqual(["steel", "water", "bottles", "summer"]); expect(searchWords("is it ok")).toEqual([]); expect(searchWords("a b c d e f g h i j k l m n o p q r s t u v w x y z ab abc abd abe abf abg abh")).toHaveLength(5); });
  it("uses real stock, sales and margin before GST, and leaves margin empty without a cost", () => {
    const f = shopFacts([{ id: "p1", name: "Bottle", sku: "B1", price: "1180", unitCost: "500", taxRate: 18 }, { id: "p2", name: "Cap", sku: "C1", price: "100", unitCost: "0", taxRate: 0 }], new Map([["p1", 7]]), new Map([["p1", 30]]));
    expect(f).toEqual([{ name: "Bottle", sku: "B1", price: 1180, cost: 500, gst: 18, stock: 7, sold: 30, margin: 50 }, { name: "Cap", sku: "C1", price: 100, cost: 0, gst: 0, stock: 0, sold: 0, margin: null }]);
  });
});
