import ResearchAsk from "./ResearchAsk"; import { aiReady } from "@/lib/ai";
import Link from "next/link"; import type { ReactNode } from "react";
import { Shell } from "@/components/Shell"; import { inp, btn, Panel } from "@/components/ui"; import { ctx } from "@/lib/ctx";
import { RANGES, parseFilters, loadAnalytics, qs, type Analytics, type Filters as Flt } from "@/lib/research";
export const inr = (x: number) => `₹${Math.round(x).toLocaleString("en-IN")}`;
export const TABS: [string, string, string][] = [["asin", "Product finder", "/asin"], ["overview", "Overview", ""], ["orders", "Orders", "/orders"], ["buyers", "Buyers", "/buyers"], ["regions", "Regions", "/regions"], ["products", "Products", "/products"], ["returns", "Returns", "/returns"], ["ideas", "New product ideas", "/ideas"], ["calendar", "Selling calendar", "/calendar"]];
export function Tabs({ active, q = "" }: { active: string; q?: string }) {
  return <nav aria-label="Research sections" className="-mx-1 flex gap-1 overflow-x-auto px-1 pb-1 print:hidden">{TABS.map(([k, label, path]) => <Link key={k} href={`/research${path}${["asin", "ideas", "calendar"].includes(k) ? "" : q}`} aria-current={active === k ? "page" : undefined} className={`shrink-0 rounded-full border px-4 py-1.5 text-sm backdrop-blur transition ${active === k ? "border-brand bg-brand text-white shadow" : "border-edge/70 bg-surface/50 hover:bg-surface/80"}`}>{label}</Link>)}</nav>;
}
export function Delta({ d, invert = false }: { d: number | null; invert?: boolean }) {
  if (d === null) return <span className="text-xs text-ink/65">no earlier data</span>; const good = invert ? d < 0 : d > 0, flat = d === 0;
  return <span className={`inline-flex items-center gap-1 text-xs font-semibold ${flat ? "text-ink/70" : good ? "text-emerald-700 dark:text-emerald-300" : "text-danger"}`}><span aria-hidden>{flat ? "–" : d > 0 ? "▲" : "▼"}</span>{Math.abs(d)}%<span className="font-normal text-ink/65">vs earlier</span></span>;
}
export function Kpi({ label, value, delta, invert, hint }: { label: string; value: string; delta?: number | null; invert?: boolean; hint?: string }) {
  return <div className="glass p-4 md:p-5"><div className="flex items-center gap-2 text-sm text-ink/70"><span className="h-2 w-2 shrink-0 rounded-full bg-brand" />{label}</div><div className="mt-2 break-words text-2xl font-bold tabular-nums tracking-tight sm:text-3xl">{value}</div><div className="mt-1 min-h-4">{delta !== undefined ? <Delta d={delta} invert={invert} /> : hint ? <span className="text-xs text-ink/65">{hint}</span> : null}</div></div>;
}
/** Horizontal bars: the widest row is 100%. */
export function HBars({ rows, empty = "Nothing to show yet." }: { rows: { label: string; value: number; text: string; sub?: ReactNode }[]; empty?: string }) {
  const max = Math.max(1, ...rows.map((r) => r.value)); if (!rows.length) return <p className="text-sm text-ink/70">{empty}</p>;
  return <ul className="space-y-3">{rows.map((r) => <li key={r.label}><div className="flex items-baseline justify-between gap-3 text-sm"><span className="min-w-0 truncate font-medium">{r.label}</span><span className="shrink-0 tabular-nums text-ink/70">{r.text}</span></div><div className="mt-1 h-2.5 overflow-hidden rounded-full bg-brand/10" role="img" aria-label={`${r.label}: ${r.text}`}><div className="h-full rounded-full bg-gradient-to-r from-brandLight to-brand" style={{ width: `${Math.max(2, (r.value / max) * 100)}%` }} /></div>{r.sub ? <div className="mt-0.5 text-xs text-ink/65">{r.sub}</div> : null}</li>)}</ul>;
}
/** A responsive area chart drawn as SVG (no chart library needed on the server). */
export function Trend({ data, label = "Revenue", zoom = false }: { data: { d: string; v: number }[]; label?: string; zoom?: boolean }) {
  if (data.length < 2) return <p className="text-sm text-ink/70">Not enough orders in this period to draw a trend.</p>;
  // zoom: a price chart starts near its lowest price, so small changes can be seen. Text is HTML, so it keeps its size at any width.
  const vs = data.map((x) => x.v), top = Math.max(1, ...vs), low = Math.min(...vs), gap = (top - low) * 0.15 || top * 0.1, max = zoom ? top + gap : top, min = zoom ? Math.max(0, low - gap) : 0;
  const x = (i: number) => (i * 100) / (data.length - 1), y = (v: number) => 100 - ((v - min) / (max - min)) * 100, pts = data.map((p, i) => `${x(i).toFixed(2)},${y(p.v).toFixed(2)}`).join(" "), ticks = [...new Set([0, 1, 2, 3].map((k) => Math.round((k * (data.length - 1)) / 3)))];
  return <figure><div className="flex gap-2"><div aria-hidden className="flex h-48 w-14 shrink-0 flex-col justify-between text-right text-[11px] tabular-nums text-ink/60"><span>{inr(max)}</span><span>{inr((max + min) / 2)}</span><span>{inr(min)}</span></div>
    <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="h-48 min-w-0 flex-1 text-brand" role="img" aria-label={`${label} over time, from ${inr(low)} to ${inr(top)}`}>{[0, 50, 100].map((t) => <line key={t} x1="0" x2="100" y1={t} y2={t} stroke="rgba(100,130,145,.3)" vectorEffect="non-scaling-stroke" strokeDasharray="3 4" />)}<polygon points={`0,100 ${pts} 100,100`} fill="currentColor" opacity=".13" /><polyline points={pts} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round" vectorEffect="non-scaling-stroke" /></svg></div>
    <div aria-hidden className="mt-1.5 flex justify-between pl-16 text-[11px] text-ink/60">{ticks.map((i) => <span key={i}>{data[i].d}</span>)}</div>
    <figcaption className="mt-2 flex justify-between gap-3 text-xs text-ink/70"><span>{label}</span><span>Lowest {inr(low)} · Highest {inr(top)}</span></figcaption></figure>;
}
export function Heatmap({ a }: { a: Analytics }) {
  const max = Math.max(1, ...a.heat.flat());
  return <div className="overflow-x-auto"><table className="w-full min-w-[420px] border-separate border-spacing-1 text-center text-xs"><thead><tr><th /><>{a.BLK.map((b) => <th key={b} className="pb-1 font-medium text-ink/70">{b}</th>)}</></tr></thead><tbody>{a.DAY.map((d, i) => <tr key={d}><th className="pr-2 text-right font-medium text-ink/70">{d}</th>{a.heat[i].map((v, j) => <td key={j} title={`${d}, ${a.BLK[j]}: ${v} orders`} className="h-9 rounded-md tabular-nums" style={{ background: `rgba(37,99,235,${v ? 0.12 + 0.78 * (v / max) : 0.05})`, color: v / max > 0.55 ? "#fff" : "#0f172a" }}>{v || ""}</td>)}</tr>)}</tbody></table></div>;
}
export { Spark } from "./Spark";
export const Note = ({ children }: { children: ReactNode }) => <p className="rounded-xl border border-turmeric/40 bg-turmeric/10 px-4 py-2 text-sm text-ink/80">{children}</p>;
export function Filters({ f, states, action }: { f: Flt; states: string[]; action: string }) {
  return <form method="get" action={action} className="glass flex flex-wrap items-end gap-3 p-3 print:hidden"><label className="text-xs text-ink/70">Period<select name="range" defaultValue={String(f.days)} className={`${inp} mt-1 min-w-40`}>{RANGES.map((r) => <option key={r.days} value={r.days}>{r.label}</option>)}</select></label><label className="text-xs text-ink/70">State<select name="state" defaultValue={f.state} className={`${inp} mt-1 min-w-44`}><option value="">All states</option>{[...states, "Not set"].map((s) => <option key={s} value={s}>{s === "Not set" ? "State not set" : s}</option>)}</select></label><button className={btn}>Apply</button></form>;
}
/** Shared frame for every "your store" tab: signs the person in, reads the filters, loads the numbers once. */
export async function DataPage({ tab, sp, children }: { tab: string; sp: Promise<{ range?: string; state?: string }>; children: (a: Analytics) => ReactNode }) {
  const c = await ctx(), f = parseFilters(await sp), a = await loadAnalytics(c.orgId, f), label = TABS.find((t) => t[0] === tab)?.[1] ?? "Research";
  return <Shell title={`Research: ${label}`} active="Research" admin={c.op}><Tabs active={tab} q={qs(f)} />{tab === "overview" && <ResearchAsk ready={aiReady()} />}<Filters f={f} states={a.states} action={`/research${TABS.find((t) => t[0] === tab)?.[2] ?? ""}`} />{!a.hasData ? <Panel title="No orders in this period"><p className="text-sm text-ink/70">Trends are built from your own orders. Confirm or dispatch some orders (or load the sample data in Settings) and this page fills in. You can also explore <Link href="/research/ideas" className="text-brand underline">new product ideas</Link> without any orders.</p></Panel> : children(a)}</Shell>;
}
