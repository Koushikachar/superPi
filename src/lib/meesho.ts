import { parseCsv } from "./csv"; import type { ChanOrder } from "./channels";
/** Meesho gives sellers no public connection, so orders come in from the orders file a seller downloads from Meesho's supplier panel.
 *  shortcut: column names are matched loosely because Meesho publishes no file format; check against a real file and tighten if it differs. */
export type MeeshoOrder = ChanOrder & { size: string };
export const MEESHO_MAX = 300;
const flat = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, ""), OPEN = /^(pending|readytoship|rts)$/;
export function parseMeesho(text: string): { orders: MeeshoOrder[]; ignored: number; error?: string } {
  const none = (error: string) => ({ orders: [], ignored: 0, error });
  if (text.startsWith("PK")) return none("That is an Excel or zip file. Save it as CSV first");
  const rows = parseCsv(text.replace(/^﻿/, "")).filter((r) => r.some((c) => c.trim())), head = (rows[0] ?? []).map(flat);
  const col = (...names: string[]) => { for (const n of names) { const i = head.findIndex((h) => h.startsWith(n)); if (i >= 0) return i; } return -1; };
  const no = col("suborder"), sku = col("sku", "suppliersku"), qty = col("quantity", "qty"), size = col("size"), st = col("reasonforcreditentry", "orderstatus", "status"), price = col("supplierdiscountedprice", "supplierlistedprice");
  if (no < 0 || sku < 0 || qty < 0) return none("This file needs the columns Sub Order No, SKU and Quantity. Download the orders file from Meesho again");
  if (st < 0) return none("This file has no order status column (Reason for Credit Entry), so shipped orders can't be told apart");
  const cell = (r: string[], i: number) => (i < 0 ? "" : (r[i] ?? "").trim()), num = (s: string) => { const t = s.replace(/[₹,\s]|rs\.?/gi, ""); return t !== "" && Number.isFinite(Number(t)) ? Number(t) : null; };
  const open = new Map<string, MeeshoOrder>(), shut = new Set<string>();
  for (const r of rows.slice(1)) {
    const id = cell(r, no); if (!/^[\w-]{1,60}$/.test(id)) continue;
    if (!OPEN.test(flat(cell(r, st)))) { shut.add(id); continue; }
    if (!open.has(id)) open.set(id, { ref: `meesho:${id}`, label: id, customer: `Meesho ${id}`, currency: "INR", gstIncluded: true, size: cell(r, size), lines: [{ sku: cell(r, sku), qty: num(cell(r, qty)) ?? 0, price: num(cell(r, price)) }] });
  }
  for (const id of shut) open.delete(id);
  return open.size > MEESHO_MAX ? none(`Upload up to ${MEESHO_MAX} open orders at a time`) : { orders: [...open.values()], ignored: shut.size };
}
/** A seller may keep one SKU per size (TEE-M) or one for all sizes (TEE). */
export const matchSku = (sku: string, size: string, known: Set<string>) => (size && known.has(`${sku}-${size}`) ? `${sku}-${size}` : sku);
