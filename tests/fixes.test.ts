import { describe, it, expect } from "vitest"; import { readFileSync } from "fs";
import { GST_RATES, OLD_RATES, rateChoices, rateAllowed } from "../src/lib/gst"; import { parseCsv, validateRows } from "../src/lib/csv";
const run = (t: string, ex: string[] = []) => validateRows(parseCsv(t), new Set(ex));
describe("GST rates after GST 2.0 (22 Sep 2025)", () => {
  it("offers 0, 5, 18 and 40 for new products", () => { expect(GST_RATES).toEqual([0, 5, 18, 40]); expect(OLD_RATES).toEqual([12, 28]); expect(rateChoices()).toEqual([0, 5, 18, 40]); });
  it("keeps an old 12% or 28% product editable without forcing a change", () => { expect(rateChoices(12)).toEqual([0, 5, 12, 18, 40]); expect(rateAllowed(12, 12)).toBe(true); expect(rateAllowed(28, 28)).toBe(true); });
  it("never lets a product move onto an old rate", () => { expect(rateAllowed(12)).toBe(false); expect(rateAllowed(28, 18)).toBe(false); expect(rateAllowed(40)).toBe(true); expect(rateAllowed(7)).toBe(false); });
  it("no page still lists the old slabs by hand", () => { for (const f of ["src/app/(app)/products/page.tsx", "src/app/(app)/products/[id]/page.tsx", "src/app/(app)/products/variants/page.tsx", "src/app/(app)/kits/page.tsx"]) expect(readFileSync(f, "utf8"), f).not.toMatch(/\[0, ?5, ?12, ?18, ?28\]/); });
});
describe("product import accepts everyday spreadsheets", () => {
  it("reads common header names, rupee signs, commas, GST and HSN", () => {
    const r = run('﻿Item Code,Product Name,Selling Price,Cost Price,Reorder Level,Opening Stock,GST %,HSN Code\nTEE-1,"Tee, M","₹1,299","₹ 650",5,"1,200",18%,6109');
    expect(r.errors).toEqual([]); expect(r.valid[0]).toEqual({ sku: "TEE-1", name: "Tee, M", price: 1299, cost: 650, reorder: 5, opening: 1200, taxRate: 18, hsn: "6109" });
  });
  it("still takes the original column names, with GST 0 when no column is given", () => { expect(run("sku,name,hsn,price,unit_cost\nA,B,6109,10,5").valid[0]).toMatchObject({ sku: "A", taxRate: 0, hsn: "6109" }); });
  it("needs an HSN code on every row", () => { expect(run("sku,name,price,unit_cost\nA,B,10,5").errors[0].msg).toMatch(/hsn/); expect(run("sku,name,hsn,price,unit_cost\nA,B,,10,5").errors[0].msg).toMatch(/HSN is empty/); });
  it("explains a wrong GST rate or HSN instead of saving it", () => {
    const r = run("sku,name,price,cost,gst,hsn\nA,B,1,1,12,61\nC,D,1,1,18,12AB"); expect(r.valid).toEqual([]);
    expect(r.errors[0].msg).toMatch(/GST rate must be 0, 5, 18 or 40/); expect(r.errors[1].msg).toMatch(/HSN/);
  });
  it("names what is missing in plain words", () => { expect(run("sku,name\nA,B").errors[0].msg).toMatch(/hsn, price, unit_cost/); expect(run("sku,name\nA,B").errors[0].msg).toMatch(/HSN.*Selling price.*Cost price/); });
  it("ships a template that imports cleanly", () => { const r = run(readFileSync("public/templates/products.csv", "utf8")); expect(r.errors).toEqual([]); expect(r.valid.length).toBeGreaterThan(0); });
});
