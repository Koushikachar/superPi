import { describe, it, expect } from "vitest"; import { readFileSync } from "fs"; import { nextNumbered } from "../src/lib/numbering";
const clash = () => Object.assign(new Error("Unique constraint"), { code: "P2002" });
describe("order and invoice numbers", () => {
  it("tries again when another save took the same number, and gets the next one", async () => {
    const taken = new Set([7]); let tries = 0;
    const n = await nextNumbered(async () => { tries++; const next = tries === 1 ? 7 : 8; if (taken.has(next)) throw clash(); taken.add(next); return next; });
    expect(n).toBe(8); expect(tries).toBe(2);
  });
  it("gives up after 3 clashes and never swallows other errors", async () => {
    let t = 0; await expect(nextNumbered(async () => { t++; throw clash(); })).rejects.toMatchObject({ code: "P2002" }); expect(t).toBe(3);
    t = 0; await expect(nextNumbered(async () => { t++; throw new Error("db down"); })).rejects.toThrow("db down"); expect(t).toBe(1);
  });
  it("new orders and invoices use it", () => { const s = readFileSync("src/app/actions.ts", "utf8"); expect(s).toMatch(/const created = await nextNumbered\(\(\) => db\.\$transaction/); expect(s).toMatch(/invId = await nextNumbered\(\(\) => db\.\$transaction/); });
});
