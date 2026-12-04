"use client";
import { useActionState, useState } from "react"; import SubmitButton from "@/components/SubmitButton"; import DealCalc from "./DealCalc"; import { inp, btn } from "@/components/ui"; import { readScreenshot, type ShotRes } from "@/app/(app)/research/asin/shot-actions"; import type { Shot } from "@/lib/shot";
const NAMES = { amazon: "Amazon", flipkart: "Flipkart", meesho: "Meesho", shopify: "Shopify", other: "Other shop" };
/** Upload a picture of any shop's product page; check what was read, then work out the profit. */
export default function ShotReader({ gstRates }: { gstRates: number[] }) {
  const [r, run] = useActionState(readScreenshot, {} as ShotRes), [big, setBig] = useState(false);
  return <section className="glass p-5"><h2 className="font-semibold">Upload a product screenshot</h2><p className="mt-1 text-sm text-ink/70">From Amazon, Flipkart, Meesho, Shopify or another shop. AI reads the price, MRP and rating, and you work out your profit.</p>
    <form action={run} className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-end"><label className="block min-w-0 flex-1 text-sm">Screenshot (PNG, JPG or WebP, up to 4 MB)<input name="shot" type="file" accept="image/png,image/jpeg,image/webp" required onChange={(e) => { const tooBig = (e.target.files?.[0]?.size ?? 0) > 4_000_000; if (tooBig) e.target.value = ""; setBig(tooBig); }} className={`${inp} mt-1`} /></label><SubmitButton className={`${btn} shrink-0`} pendingText="Reading">Read screenshot</SubmitButton></form>
    <p className="mt-2 text-xs text-ink/65">The picture is sent to Google Gemini to be read and isn&apos;t saved in Superpi. On Gemini&apos;s free tier Google may use it to improve its products, and people may review it. Upload only the product page, with no names, addresses or account details.</p>
    {big && <p role="alert" className="mt-2 text-sm text-danger">That picture is larger than 4 MB. Crop it or take a smaller screenshot.</p>}
    {r.error && <p role="alert" className="mt-2 text-sm text-danger">{r.error}</p>}
    {r.shot && <Result key={r.id} s={r.shot} gstRates={gstRates} />}</section>;
}
function Result({ s, gstRates }: { s: Shot; gstRates: number[] }) {
  const [v, set] = useState({ title: s.title ?? "", mrp: String(s.mrp ?? ""), rating: String(s.rating ?? "") }), mrp = Number(v.mrp), rating = Number(v.rating), off = s.price && mrp > s.price ? Math.round((1 - s.price / mrp) * 100) : 0;
  const field = (k: keyof typeof v, label: string, hint?: string) => <label className="block text-sm">{label}<input value={v[k]} onChange={(e) => set({ ...v, [k]: e.target.value })} placeholder="Not shown" inputMode={k === "title" ? "text" : "decimal"} className={`${inp} mt-1`} />{hint && <span className="mt-0.5 block text-xs text-ink/65">{hint}</span>}</label>;
  return <div role="status" className="mt-5 border-t border-edge/70 pt-4"><p className="rounded-xl border border-turmeric/40 bg-turmeric/10 px-4 py-2 text-sm">Read from your {NAMES[s.marketplace]} screenshot. AI can misread a number, so check each one before you decide.</p>
    <div className="mt-3 grid gap-3 sm:grid-cols-[2fr_1fr_1fr]">{field("title", "Product")}{field("mrp", "MRP (₹)", off > 0 ? `${off}% off at ₹${s.price?.toLocaleString("en-IN")}` : undefined)}{field("rating", "Rating out of 5", s.ratings ? `${s.ratings.toLocaleString("en-IN")} ratings` : undefined)}</div>
    <div className="mt-4"><DealCalc asin="" title={v.title} image={null} price={s.price} feesSelf={null} feesFba={null} cost={null} gstRates={gstRates} facts={{ sellers: null, rank: null, permission: null, rating: rating > 0 && rating <= 5 ? rating : null }} canWatch={false} shop={s.marketplace === "amazon" ? undefined : NAMES[s.marketplace]} /></div></div>;
}
