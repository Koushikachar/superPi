"use client";
import { useState } from "react"; import { maxCost, profitOf, verdict } from "@/lib/scout"; import { inp, ghost } from "@/components/ui"; import ActionForm from "@/components/ActionForm"; import { watchAsin } from "@/app/(app)/research/asin/actions";
const rs = (n: number) => `₹${n.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`, n0 = (v: string) => { const x = parseFloat(v); return Number.isFinite(x) && x >= 0 ? x : 0; };
const TONE = { good: "bg-emerald-100 text-emerald-900", maybe: "bg-amber-100 text-amber-900", no: "bg-red-100 text-red-900", unknown: "bg-lavender text-navy" };
type Fact = { sellers: number | null; rank: number | null; permission: "allowed" | "approval" | "blocked" | null; rating: number | null };
/** Type your cost, see if reselling this product makes money. Amazon's own fee estimate fills in the fee when it is known. */
export default function DealCalc({ asin, title, image, price, feesSelf, feesFba, cost, gstRates, facts, canWatch, shop }: { asin: string; title: string; image: string | null; price: number | null; feesSelf: number | null; feesFba: number | null; cost: number | null; gstRates: number[]; facts: Fact; canWatch: boolean; shop?: string }) {
  const [fba, setFba] = useState(false), known = fba ? feesFba : feesSelf;
  const [v, set] = useState({ price: price ? String(price) : "", cost: cost ? String(cost) : "", fees: known !== null ? String(known) : "", ship: "60", gst: "18" });
  const d = { price: n0(v.price), cost: n0(v.cost), fees: n0(v.fees), ship: n0(v.ship), gst: n0(v.gst) }, ready = d.price > 0 && d.cost > 0 && v.fees !== "", p = profitOf(d), r = verdict({ cost: ready ? d.cost : null, margin: ready ? p.margin : null, roi: ready ? p.roi : null, ...facts });
  const pick = (on: boolean) => { const f = on ? feesFba : feesSelf; setFba(on); set({ ...v, fees: f !== null ? String(f) : "", ship: on ? "0" : "60" }); };
  const field = (k: keyof typeof v, label: string, hint?: string) => <label className="block text-sm">{label}<input inputMode="decimal" value={v[k]} onChange={(e) => set({ ...v, [k]: e.target.value })} className={`${inp} mt-1`} />{hint && <span className="mt-0.5 block text-xs text-ink/65">{hint}</span>}</label>;
  return <div className="grid gap-5 lg:grid-cols-2">
    <div className="space-y-3"><div className="flex gap-2" role="group" aria-label="Who ships">{(shop ? [] : [["I ship it", false], ["Amazon ships it (FBA)", true]]).map(([l, on]) => <button key={String(l)} type="button" aria-pressed={fba === on} onClick={() => pick(on as boolean)} className={`${ghost} ${fba === on ? "!border-brand !bg-brand !text-white" : ""}`}>{l}</button>)}</div>
      <div className="grid grid-cols-2 gap-3">{field("cost", "What you pay per unit (₹)")}{field("price", "Selling price (₹)", "GST included")}{field("fees", shop ? "Marketplace fees (₹)" : "Amazon fees (₹)", known !== null && v.fees === String(known) ? "Amazon's estimate at today's price" : shop ? "Type it in from the shop's fee page. Enter 0 if none" : "Type it in. Amazon's fee page shows it")}{field("ship", "Your shipping and packing (₹)")}
        <label className="block text-sm">GST rate (%)<select value={v.gst} onChange={(e) => set({ ...v, gst: e.target.value })} className={`${inp} mt-1`}>{gstRates.map((g) => <option key={g}>{g}</option>)}</select></label></div></div>
    <div><div className={`rounded-2xl p-5 ${TONE[r.key]}`} role="status"><p className="text-sm font-medium">Should you resell it?</p><p className="text-2xl font-bold">{r.title}</p>{ready && <p className="mt-1 text-sm">You keep <b>{rs(p.profit)}</b> per sale · {p.margin}% margin · {p.roi}% return on your money</p>}</div>
      <ul className="mt-3 space-y-1 text-sm">{r.good.map((x) => <li key={x} className="text-emerald-700 dark:text-emerald-300">✓ {x}</li>)}{r.bad.map((x) => <li key={x} className="text-danger">✗ {x}</li>)}</ul>
      {d.price > 0 && v.fees !== "" && <p className="mt-3 text-sm">Pay at most <b>{rs(maxCost(d))}</b> per unit to keep a 20% margin.</p>}
      <p className="mt-2 text-xs text-ink/65">An estimate from the numbers shown. It doesn't count returns, ads or storage.</p>
      {canWatch && <ActionForm className="mt-3" action={watchAsin} button="Watch this product" pending="Saving" btnClass={ghost} inline><input type="hidden" name="asin" value={asin} /><input type="hidden" name="title" value={title} /><input type="hidden" name="image" value={image ?? ""} /><input type="hidden" name="cost" value={v.cost} /><input type="hidden" name="price" value={price ?? ""} /></ActionForm>}</div>
  </div>;
}
