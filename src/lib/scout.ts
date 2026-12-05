/** The maths behind "should I buy and resell this?". Pure functions: no network, no database, and every answer comes with its reasons. */
export const ASIN_RE = /^(B0[A-Z0-9]{8}|\d{9}[\dX])$/;
/** Accepts an ASIN or a pasted Amazon product link. */
export function readAsin(s: unknown): string | null {
  const t = String(s ?? "").trim(), m = t.match(/\/(?:dp|gp\/product|gp\/aw\/d|product)\/([A-Za-z0-9]{10})(?=[/?#]|$)/), a = (m?.[1] ?? t).toUpperCase(); return ASIN_RE.test(a) ? a : null;
}
export type Deal = { price: number; cost: number; fees: number; ship: number; gst: number };
const r2 = (x: number) => Math.round(x * 100) / 100;
/** What you keep on one sale. The price includes GST, which goes to the government. */
export function profitOf(d: Deal) {
  const net = d.price / (1 + d.gst / 100), profit = net - d.fees - d.ship - d.cost;
  return { tax: r2(d.price - net), profit: r2(profit), margin: net > 0 ? r2((profit / net) * 100) : 0, roi: d.cost > 0 ? r2((profit / d.cost) * 100) : 0 };
}
/** The most you can pay per unit and still keep `target`% of the price before GST. */
export function maxCost(d: Omit<Deal, "cost">, target = 20) { const net = d.price / (1 + d.gst / 100); return Math.max(0, r2(net * (1 - target / 100) - d.fees - d.ship)); }
/** One price per week for the past year. Keepa only records changes, so each week shows the last price known by then. */
export function weekly(points: { t: number; price: number }[], now = Date.now()): { t: number; price: number }[] {
  const p = [...points].sort((a, b) => a.t - b.t), out: { t: number; price: number }[] = []; let i = 0, last: number | null = null;
  for (let w = 52; w >= 0; w--) { const t = now - w * 7 * 864e5; while (i < p.length && p[i].t <= t) last = p[i++].price; if (last !== null) out.push({ t, price: last }); }
  return out;
}
/** What the product usually sells for, and how we know. */
export function marketValue({ avg90, now, past }: { avg90: number | null; now: number | null; past: number[] }): { value: number | null; basis: string } {
  if (avg90) return { value: avg90, basis: "Average of the last 90 days" };
  if (past.length >= 5) return { value: r2(past.reduce((a, b) => a + b, 0) / past.length), basis: `Average of ${past.length} saved prices` };
  return { value: now, basis: now === null ? "Not known" : "Today's price. No past prices yet" };
}
export type Timing = { key: "buy" | "wait" | "normal" | "unknown"; text: string };
/** Is today's price low compared with its own past? Needs 5 past prices, so it never guesses from one or two. */
export function timing(now: number | null, past: number[], avg90?: number | null): Timing {
  if (now === null) return { key: "unknown", text: "No price right now, so timing can't be judged." };
  if (!avg90 && past.length < 5) return { key: "unknown", text: "Not enough past prices yet. Watch this product and Superpi saves its price every day." };
  const avg = avg90 || past.reduce((a, b) => a + b, 0) / past.length, d = Math.round((now / avg - 1) * 100), basis = avg90 ? "90-day average" : `average of ${past.length} saved prices`;
  if (d <= -8) return { key: "buy", text: `Today's price is ${-d}% below its ${basis}. Good time to buy.` };
  if (d >= 8) return { key: "wait", text: `Today's price is ${d}% above its ${basis}. Waiting may be cheaper.` };
  return { key: "normal", text: `Today's price is close to its ${basis}.` };
}
export type Verdict = { key: "good" | "maybe" | "no" | "unknown"; title: string; good: string[]; bad: string[] };
export function verdict(x: { cost: number | null; margin: number | null; roi: number | null; sellers: number | null; rank: number | null; permission: "allowed" | "approval" | "blocked" | null; rating: number | null }): Verdict {
  const good: string[] = [], bad: string[] = [], rk = x.rank?.toLocaleString("en-IN");
  if (x.permission === "blocked") bad.push("Amazon doesn't let your account sell this product."); else if (x.permission === "approval") bad.push("You need Amazon's approval before you can sell this."); else if (x.permission === "allowed") good.push("Your account is allowed to sell this.");
  if (x.sellers !== null) { if (x.sellers > 0 && x.sellers <= 5) good.push(`Only ${x.sellers} seller${x.sellers === 1 ? "" : "s"} of new stock.`); else if (x.sellers >= 15) bad.push(`${x.sellers} sellers compete on it.`); }
  if (x.rank !== null) { if (x.rank <= 20000) good.push(`Sales rank ${rk}: likely sells often.`); else if (x.rank >= 200000) bad.push(`Sales rank ${rk}: likely sells slowly.`); }
  if (x.rating !== null && x.rating < 3.5) bad.push(`Rated ${x.rating} out of 5, so expect returns.`);
  if (x.permission === "blocked") return { key: "no", title: "Don't buy: you can't sell it", good, bad };
  if (!x.cost || x.margin === null || x.roi === null) return { key: "unknown", title: "Enter your cost to see the answer", good, bad };
  if (x.margin >= 15) good.push(`${x.margin}% margin.`); else bad.push(x.margin <= 0 ? "You lose money on every sale." : `Only ${x.margin}% margin.`);
  if (x.margin <= 0) return { key: "no", title: "Don't buy at this cost", good, bad };
  if (x.margin >= 15 && x.roi >= 25 && !bad.length) return { key: "good", title: "Looks worth buying", good, bad };
  return { key: "maybe", title: "Could work, but check the warnings", good, bad };
}
