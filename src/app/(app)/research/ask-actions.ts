"use server";
import { db } from "@/lib/db"; import { ctx } from "@/lib/ctx"; import { complete, AiError } from "@/lib/ai"; import { aiAllowed } from "@/lib/ratelimit"; import { searchWords, shopFacts, ASK_PROMPT, type Fact } from "@/lib/research-ask";
export type Ask = { q?: string; answer?: string; error?: string; facts?: Fact[] };
/** Research search: the seller's own matching products (real numbers) plus a free-AI answer for everything else. Nothing is saved. */
export async function askResearch(_: Ask, fd: FormData): Promise<Ask> {
  const c = await ctx(), q = String(fd.get("q") ?? "").trim().slice(0, 300); if (q.length < 2) return { error: "Type a product or a question" };
  if (!(await aiAllowed(c.orgId))) return { q, error: "You've used the AI a lot in a short time. Try again later" };
  const words = searchWords(q), since = new Date(Date.now() - 90 * 864e5);
  const ps = words.length ? await db.product.findMany({ where: { orgId: c.orgId, archived: false, OR: words.flatMap((w) => [{ name: { contains: w, mode: "insensitive" as const } }, { sku: { contains: w, mode: "insensitive" as const } }]) }, take: 8, select: { id: true, name: true, sku: true, price: true, unitCost: true, taxRate: true } }) : [];
  const ids = ps.map((p) => p.id), [bal, sold] = ids.length ? await Promise.all([db.stockBalance.groupBy({ by: ["productId"], where: { orgId: c.orgId, productId: { in: ids } }, _sum: { sellable: true, reserved: true } }),
    db.orderLine.groupBy({ by: ["productId"], where: { productId: { in: ids }, order: { orgId: c.orgId, status: { in: ["DISPATCHED", "DELIVERED"] }, createdAt: { gte: since } } }, _sum: { qty: true } })]) : [[], []];
  const facts = shopFacts(ps, new Map(bal.map((b) => [b.productId, (b._sum.sellable ?? 0) - (b._sum.reserved ?? 0)])), new Map(sold.map((s) => [s.productId, s._sum.qty ?? 0])));
  try {
    const m = await complete([{ role: "system", content: ASK_PROMPT }, { role: "user", content: `Question: ${q}\n\nThe seller's own matching products:\n${facts.length ? facts.map((f) => `- ${f.name} (${f.sku}): price ₹${f.price}, cost ₹${f.cost}, GST ${f.gst}%, in stock ${f.stock}, sold ${f.sold} in 90 days`).join("\n") : "none"}` }], { temperature: 0.4, maxTokens: 500, role: "product" });
    return { q, facts, answer: (m.content ?? "").replace(/\*\*/g, "").trim().slice(0, 3000) || "The AI didn't answer. Try again" };
  } catch (e) { return { q, facts, error: e instanceof AiError ? e.message : "The AI couldn't answer. Try again" }; }
}
