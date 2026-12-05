import type { Found } from "./page";
/** Made-up numbers for the "See a sample" view. The page always labels them as a sample. */
export function SAMPLE(): Found {
  const points = Array.from({ length: 52 }, (_, i) => ({ t: Date.now() - (52 - i) * 7 * 864e5, price: 860 + Math.round(Math.sin(i / 5) * 90) }));
  return { notes: [], amz: { asin: "B0SAMPLE00", title: "Sample: steel water bottle, 1 litre", brand: "Sample brand", image: null, category: "Water bottles", ranks: [{ title: "Home & Kitchen", rank: 5821 }], features: ["Keeps drinks cold for 24 hours", "Leak-proof lid"], weight: 480, offers: { mrp: 1499, price: 799, lowest: 749, sellers: 7, rank: 5821 }, permission: "allowed", feesSelf: { total: 148, parts: [{ name: "Referral Fee", amount: 96 }, { name: "Variable Closing Fee", amount: 52 }] }, feesFba: { total: 212, parts: [] }, notes: [] },
    keepa: { history: { points, now: 749, avg90: 865, low: 649, high: 999, rating: 4.3, reviews: 2310, drops30: 38 }, facts: { title: null, brand: null, category: "Home & Kitchen › Water bottles", image: null, features: [], weight: 480, monthly: 900, referral: 9.5, mrp: 1499, amazon: 819, buyBox: 799, lowest: 749, avg30: 840, avg90: 865, sellers: 7, rank: 5821 } } };
}
