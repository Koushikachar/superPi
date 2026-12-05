import { GST_RATES, OLD_RATES } from "./gst";
export function parseCsv(t: string): string[][] {
  const rows: string[][] = []; let row: string[] = [], f = "", q = false;
  for (let i = 0; i < t.length; i++) { const ch = t[i];
    if (q) { if (ch === '"') { if (t[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += ch; }
    else if (ch === '"') q = true; else if (ch === ",") { row.push(f); f = ""; }
    else if (ch === "\n" || ch === "\r") { if (ch === "\r" && t[i + 1] === "\n") i++; row.push(f); rows.push(row); row = []; f = ""; }
    else f += ch; }
  if (f || row.length) { row.push(f); rows.push(row); }
  return rows;
}
export type Row = { sku: string; name: string; price: number; cost: number; reorder: number; opening: number; taxRate: number; hsn: string };
export type RowError = { row: number; msg: string };
/** Column names people actually use in Excel or another tool, matched without case, spaces or symbols. The first name is the one in our template. */
const COLS: Record<string, { names: string[]; label: string }> = {
  sku: { names: ["sku", "skucode", "itemcode", "productcode", "code"], label: "SKU" },
  name: { names: ["name", "productname", "itemname", "product", "title"], label: "Name" },
  price: { names: ["price", "sellingprice", "saleprice", "salesprice", "rate"], label: "Selling price" },
  unit_cost: { names: ["unitcost", "cost", "costprice", "purchaseprice", "buyingprice"], label: "Cost price" },
  reorder_at: { names: ["reorderat", "reorderlevel", "reorderpoint", "minstock", "minimumstock"], label: "Reorder at" },
  opening_stock: { names: ["openingstock", "openingqty", "stock", "quantity", "qty"], label: "Opening stock" },
  gst_rate: { names: ["gstrate", "gst", "gstpercent", "taxrate", "tax"], label: "GST rate" },
  hsn: { names: ["hsn", "hsncode", "hsnsac", "hsnsaccode"], label: "HSN" },
};
const REQ = ["sku", "name", "hsn", "price", "unit_cost"], flat = (h: string) => h.replace(/^\ufeff/, "").toLowerCase().replace(/[^a-z0-9]/g, "");
/** "₹1,299", "Rs. 650" and "18%" become numbers; anything else stays as typed so the check below can name it. */
const amount = (v: string) => { const t = v.replace(/₹|rs\.?|inr|%|,|\s/gi, ""); return t === "" ? NaN : Number(t); };
export function validateRows(rows: string[][], existing: Set<string>) {
  const valid: Row[] = [], errors: RowError[] = [];
  const head = (rows[0] ?? []).map(flat), at: Record<string, number> = {};
  for (const [k, c] of Object.entries(COLS)) { const i = c.names.map((n) => head.indexOf(n)).find((x) => x >= 0); if (i !== undefined) at[k] = i; }
  const miss = REQ.filter((c) => at[c] === undefined);
  if (miss.length) return { valid, errors: [{ row: 1, msg: `Missing column: ${miss.join(", ")} (${miss.map((m) => COLS[m].label).join(", ")}). Download the template to see the columns` }] };
  const seen = new Map<string, number>();
  rows.slice(1).forEach((r, i) => {
    const n = i + 2; if (r.every((c) => !c.trim())) return;
    const g = (c: string) => (at[c] === undefined ? "" : (r[at[c]] ?? "").trim()), bad: string[] = [];
    const sku = g("sku"), name = g("name"), price = amount(g("price")), cost = amount(g("unit_cost")), hsn = g("hsn");
    const reorder = g("reorder_at") === "" ? 0 : amount(g("reorder_at")), opening = g("opening_stock") === "" ? 0 : amount(g("opening_stock")), taxRate = g("gst_rate") === "" ? 0 : amount(g("gst_rate"));
    if (!sku) bad.push("SKU is empty"); else if (seen.has(sku)) bad.push(`Duplicate SKU in file (first on row ${seen.get(sku)})`); else if (existing.has(sku)) bad.push("SKU already exists in your catalog");
    if (!name) bad.push("Name is empty");
    if (!(price >= 0) || !isFinite(price)) bad.push("Selling price must be a number, 0 or more");
    if (!(cost >= 0) || !isFinite(cost)) bad.push("Cost price must be a number, 0 or more");
    if (!Number.isInteger(reorder) || reorder < 0) bad.push("Reorder at must be a whole number, 0 or more");
    if (!Number.isInteger(opening) || opening < 0) bad.push("Opening stock must be a whole number, 0 or more");
    if (!GST_RATES.includes(taxRate)) bad.push(`GST rate must be 0, 5, 18 or 40${OLD_RATES.includes(taxRate) ? " (12% and 28% ended on 22 Sep 2025)" : ""}`);
    if (!/^\d{4}$|^\d{6}$|^\d{8}$/.test(hsn)) bad.push(hsn ? "HSN must be 4, 6 or 8 digits" : "HSN is empty");
    if (sku && !seen.has(sku)) seen.set(sku, n);
    if (bad.length) errors.push({ row: n, msg: bad.join("; ") }); else valid.push({ sku, name, price, cost, reorder, opening, taxRate, hsn });
  });
  return { valid, errors };
}

export type SupplierRow = { name: string; phone: string; email: string };
export function validateSuppliers(rows: string[][], existing: Set<string>) {
  const valid: SupplierRow[] = [], errors: RowError[] = [];
  const head = (rows[0] ?? []).map((h) => h.trim().toLowerCase().replace(/^\ufeff/, ""));
  if (!head.includes("name")) return { valid, errors: [{ row: 1, msg: "Missing column: name" }] };
  const ix = (c: string) => head.indexOf(c), seen = new Map<string, number>();
  rows.slice(1).forEach((r, i) => {
    const n = i + 2; if (r.every((c) => !c.trim())) return;
    const g = (c: string) => (r[ix(c)] ?? "").trim(), name = g("name"), phone = g("phone"), email = g("email"), k = name.toLowerCase(), bad: string[] = [];
    if (!name) bad.push("Name is empty"); else if (seen.has(k)) bad.push(`Duplicate supplier in file (first on row ${seen.get(k)})`); else if (existing.has(k)) bad.push("A supplier with this name already exists");
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) bad.push("Email isn't valid");
    if (name && !seen.has(k)) seen.set(k, n);
    if (bad.length) errors.push({ row: n, msg: bad.join("; ") }); else valid.push({ name, phone, email });
  });
  return { valid, errors };
}

/** Spreadsheet-safe CSV: values starting with = + - @ (or a tab / carriage return) are prefixed so Excel can't run them as formulas. */
export const csvCell = (v: unknown) => { let s = String(v ?? ""); if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = "'" + s; return `"${s.replace(/"/g, '""')}"`; };
export const toCsv = (head: string[], rows: unknown[][]) => [head.map(csvCell).join(","), ...rows.map((r) => r.map(csvCell).join(","))].join("\n");
