"use client";
import { useActionState } from "react"; import SubmitButton from "@/components/SubmitButton"; import { inp, btn } from "@/components/ui"; import { askResearch, type Ask } from "@/app/(app)/research/ask-actions";
const rs = (n: number) => `₹${n.toLocaleString("en-IN")}`;
/** Search box at the top of Research: your own products with real numbers, then a free-AI answer. */
export default function ResearchAsk({ ready }: { ready: boolean }) {
  const [r, run] = useActionState(askResearch, {} as Ask);
  return <section className="glass p-5 md:p-6"><h2 className="text-lg font-bold">Ask anything about a product</h2><p className="mt-1 text-sm text-ink/70">Type a product or a question, like &quot;steel water bottles in summer&quot; or &quot;should I sell cotton kurtis on Meesho&quot;. Your own matching products are shown with real numbers; the rest is free AI.</p>
    {!ready ? <p className="mt-3 text-sm text-ink/70">AI isn&apos;t set up on this server yet.</p> : <form action={run} className="mt-3 flex flex-col gap-2 sm:flex-row"><input name="q" defaultValue={r.q} required minLength={2} maxLength={300} placeholder="Search a product or ask a question" aria-label="Product or question" className={`${inp} min-w-0 flex-1`} /><SubmitButton className={`${btn} shrink-0`} pendingText="Thinking">Search</SubmitButton></form>}
    {r.error && <p role="alert" className="mt-3 text-sm text-danger">{r.error}</p>}
    {!!r.facts?.length && <div className="mt-4 overflow-x-auto"><table className="w-full text-sm"><thead className="text-left text-ink/65"><tr>{["Your product", "Price", "Margin", "In stock", "Sold (90 days)"].map((h) => <th key={h} className="py-1.5 pr-4 font-medium">{h}</th>)}</tr></thead>
      <tbody>{r.facts.map((f) => <tr key={f.sku} className="border-t border-edge/60"><td className="py-2 pr-4"><b>{f.name}</b> <span className="text-xs text-ink/60">{f.sku}</span></td><td className="pr-4">{rs(f.price)}</td><td className="pr-4">{f.margin === null ? "—" : `${f.margin}%`}</td><td className="pr-4">{f.stock}</td><td>{f.sold}</td></tr>)}</tbody></table></div>}
    {r.answer && <div role="status" className="mt-4 rounded-2xl border border-brand/20 bg-lavender/40 p-4 text-sm leading-relaxed dark:bg-white/[.05]"><p className="mb-2 text-xs font-semibold uppercase tracking-wide text-brand">AI answer · general knowledge, check before you buy stock</p>{r.answer.split("\n").filter(Boolean).map((l, i) => <p key={i} className={l.startsWith("- ") ? "pl-3" : "mb-1 font-medium"}>{l}</p>)}</div>}
  </section>;
}
