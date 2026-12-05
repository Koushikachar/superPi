import { PLANS } from "./plans";
/** The only facts the website assistant may use. Built from the real plan table, so limits here can never drift from the pricing page. */
export function siteFacts() {
  const f = PLANS.FREE;
  return `Superpi is inventory management software for ecommerce sellers (web app, works on phones).
Features: stock ledger that is only added to, never edited; orders (confirm, dispatch, cancel) with reservations; GST invoices, credit notes and e-way bill JSON for the GST portal's bulk upload; customers and price lists; purchases, goods receipts, supplier bills; returns with inspection; kits (bundles) and variants (size, colour); batch and expiry tracking and serial numbers; reports (stock value, receivables and payables aging, GST summary, reorder suggestions); low-stock alerts; barcode field; CSV import and export; product pictures and a business assistant that answers questions about the business's own data and writes product descriptions.
Connections (owner only): Shopify orders come in as drafts once a day or on demand, and Shopify products can be viewed next to Superpi stock. Superpi reads only; it does not change the store. Product finder: a profit calculator for an Amazon product; past prices need the seller's own paid Keepa key.
Research > Product finder can also read an uploaded screenshot of any shop's product page (price, MRP, rating) and work out profit; check the numbers it reads.
Automations (owner only): rules that send an in-app alert or an email when an order, invoice, payment, low stock or goods receipt happens, optionally only when a condition matches. "Describe a rule" lets free AI fill in the form; the owner checks it and saves.
Coming soon (not available yet): one-click Amazon and Flipkart connections, a live Meesho connection (for now the owner uploads Meesho's orders file on the Integrations page), sending stock to marketplaces, webhooks.
Plan: Free Forever for every seller: up to ${f.products} products, a team of ${f.members} (1 owner + ${f.members - 1} members), ${f.locations} warehouse${f.locations > 1 ? "s" : ""}. No card needed. There are no paid plans right now.
Start: create an account at /register (email, or continue with Google), name your business, add products.
Help or anything not covered here: the contact form at /contact. Legal: /privacy and /terms.`;
}
