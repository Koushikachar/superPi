/** Helpers for Research search. Kept apart from the server action so they can be tested. */
export type Fact = { name: string; sku: string; price: number; cost: number; gst: number; stock: number; sold: number; margin: number | null };
const STOP = new Set(["the", "and", "for", "with", "how", "what", "should", "sell", "buy", "price", "best", "much", "is", "are", "can", "my"]);
/** Words worth looking up in the seller's own products: 3+ letters, not common question words, at most 5. */
export const searchWords = (q: string) => [...new Set(q.toLowerCase().split(/[^\p{L}\p{N}-]+/u).filter((w) => w.length >= 3 && !STOP.has(w)))].slice(0, 5);
export function shopFacts(ps: { id: string; name: string; sku: string; price: unknown; unitCost: unknown; taxRate: number }[], stock: Map<string, number>, sold: Map<string, number>): Fact[] {
  return ps.map((p) => { const price = Number(p.price), cost = Number(p.unitCost), net = price / (1 + p.taxRate / 100);
    return { name: p.name, sku: p.sku, price, cost, gst: p.taxRate, stock: stock.get(p.id) ?? 0, sold: sold.get(p.id) ?? 0, margin: net > 0 && cost > 0 ? Math.round(((net - cost) / net) * 100) : null }; });
}
export const ASK_PROMPT = `You help a small Indian online seller (Amazon, Flipkart, Meesho, own website) research products.
Use the seller's own product data exactly as given; never invent their numbers. For market questions (demand, seasons, typical price range, competition, which marketplace, what to stock), give practical guidance and say it is general knowledge, not live data.
Reply in plain text under 180 words: a one-line answer first, then short "- " bullets. No markdown headings, no tables.`;
