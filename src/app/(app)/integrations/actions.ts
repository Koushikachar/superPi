"use server";
import { revalidatePath } from "next/cache"; import { z } from "zod"; import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db"; import { ctx } from "@/lib/ctx"; import { encrypt, encryptionReady } from "@/lib/secrets"; import { allow } from "@/lib/ratelimit"; import { checkLimit } from "@/lib/plan";
import { pingAmazon, type AmzSecret } from "@/lib/amazon"; import { pingFlipkart } from "@/lib/flipkart"; import { pingKeepa } from "@/lib/keepa"; import { CHANNELS, importOrders, isChannel } from "@/lib/channels"; import { matchSku, parseMeesho } from "@/lib/meesho"; import { syncChannel } from "@/lib/connections";
/** These return a message instead of redirecting: marketplaces can be slow, and a late redirect was once lost by the browser. */
export type Res = { ok?: string; error?: string; list?: string[] };
async function owner(): Promise<{ orgId: string; userId: string; op: boolean } | Res> { const c = await ctx(); return c.role === "OWNER" ? { orgId: c.orgId, userId: c.user.id, op: c.op } : { error: "Only the owner can manage integrations" }; }
const bad = (x: object): x is Res => "error" in x;
const key = z.string().trim().min(8).max(2000).regex(/^[\x21-\x7e]+$/);
async function save(o: { orgId: string; userId: string }, provider: string, config: Prisma.InputJsonObject, secret: string) {
  await db.connection.upsert({ where: { orgId_provider: { orgId: o.orgId, provider } }, update: { config, secretEnc: encrypt(secret), lastError: null, lastSyncAt: null }, create: { orgId: o.orgId, provider, config, secretEnc: encrypt(secret) } });
  await db.auditLog.create({ data: { orgId: o.orgId, actorId: o.userId, action: "connection.saved", detail: { provider } } });
  revalidatePath("/integrations");
}
/** Tests the keys with the marketplace first; nothing is stored unless they work. */
export async function connectChannel(_: Res, fd: FormData): Promise<Res> {
  const o = await owner(); if (bad(o)) return o;
  if (!encryptionReady()) return { error: "Set APP_ENC_KEY on the server first, so keys can be stored encrypted" };
  if (!(await allow(`connect:${o.orgId}`, 10, 10 * 60_000))) return { error: "Too many tries. Wait ten minutes" };
  const f = Object.fromEntries(fd);
  // Amazon private apps and Flipkart self-access apps may only serve the company that made them. Flipkart closes seller accounts that share their keys with another company,
  // so only the platform's own business may paste them. Every other seller must use one-click connect.
  if ((f.provider === "AMAZON" || f.provider === "FLIPKART") && !o.op) return { error: "This marketplace doesn't allow sharing keys. One-click connect is coming" };
  try {
    if (f.provider === "AMAZON") {
      const p = z.object({ sellerId: z.string().trim().regex(/^[A-Z0-9]{10,20}$/), clientId: key, clientSecret: key, refreshToken: key }).safeParse(f); if (!p.success) return { error: "Fill in all four boxes. The seller ID is capital letters and numbers, like A1B2C3D4E5F6G7" };
      const { sellerId, ...secret } = p.data; await pingAmazon({ sellerId, secret: secret satisfies AmzSecret }); await save(o, "AMAZON", { sellerId, via: "keys" }, JSON.stringify(secret)); return { ok: "Amazon is connected. Press Sync now to bring in orders." };
    }
    if (f.provider === "FLIPKART") {
      const p = z.object({ appId: key, appSecret: key }).safeParse(f); if (!p.success) return { error: "Fill in the application ID and secret" };
      await pingFlipkart(p.data); await save(o, "FLIPKART", {}, JSON.stringify(p.data)); return { ok: "Flipkart is connected. Press Sync now to bring in orders." };
    }
    if (f.provider === "KEEPA") { const p = key.safeParse(f.key); if (!p.success) return { error: "Paste your Keepa key" }; await pingKeepa(p.data); await save(o, "KEEPA", {}, p.data); return { ok: "Keepa is connected. Product finder now shows past prices." }; }
  } catch (e: any) { return { error: e?.code ? "Couldn't save the connection. Try again" : String(e.message).slice(0, 200) }; }
  return { error: "Unknown connection" };
}
export async function syncNow(_: Res, fd: FormData): Promise<Res> {
  const o = await owner(); if (bad(o)) return o; const ch = String(fd.get("channel")); if (!isChannel(ch)) return { error: "Unknown channel" };
  if (!(await allow(`sync:${o.orgId}:${ch}`, 4, 10 * 60_000))) return { error: "Synced a few times already. Wait ten minutes" };
  const r = await syncChannel(o.orgId, ch); revalidatePath("/orders"); revalidatePath("/integrations"); revalidatePath("/dashboard");
  if (r.error) return { error: r.error }; const n = CHANNELS[ch];
  return { ok: `${r.created} new ${n} order${r.created === 1 ? "" : "s"} saved as draft.${r.skipped ? ` ${r.skipped} couldn't come in; see why below.` : ""}` };
}
/** Meesho's orders file. Uploading the same file again is safe: an order that is already here is left alone. */
export async function uploadMeesho(_: Res, fd: FormData): Promise<Res> {
  const o = await owner(); if (bad(o)) return o;
  const f = fd.get("file"); if (!(f instanceof File) || !f.size) return { error: "Choose the orders file" }; if (f.size > 1_000_000) return { error: "The file is larger than 1 MB" };
  if (!(await allow(`meesho:${o.orgId}`, 10, 10 * 60_000))) return { error: "Uploaded many times already. Wait ten minutes" };
  const r = parseMeesho(await f.text()); if (r.error) return { error: r.error }; if (!r.orders.length) return { error: "No orders waiting to be shipped were found in this file" };
  try {
    const want = r.orders.flatMap((x) => [x.lines[0].sku, `${x.lines[0].sku}-${x.size}`]), known = new Set((await db.product.findMany({ where: { orgId: o.orgId, archived: false, sku: { in: want } }, select: { sku: true } })).map((p) => p.sku));
    const { created, skipped } = await importOrders(o.orgId, r.orders.map(({ size, ...x }) => ({ ...x, lines: x.lines.map((l) => ({ ...l, sku: matchSku(l.sku, size, known) })) }))), here = r.orders.length - created - skipped.length;
    revalidatePath("/orders"); revalidatePath("/dashboard");
    return { ok: `${created} new Meesho order${created === 1 ? "" : "s"} saved as draft.${here ? ` ${here} were already here.` : ""}${r.ignored ? ` ${r.ignored} shipped or cancelled left out.` : ""}${skipped.length ? ` ${skipped.length} couldn't come in:` : ""}`, list: skipped.slice(0, 10).map((s) => `${s.label}: ${s.why}`) };
  } catch { return { error: "Couldn't save the orders. Upload the file again; orders already saved won't repeat" }; }
}
/** Adds a marketplace listing as a Superpi product, so its orders can come in. Stock starts at 0: count it here, because Superpi is where stock is kept. */
export async function addListing(_: Res, fd: FormData): Promise<Res> {
  const o = await owner(); if (bad(o)) return o;
  const p = z.object({ sku: z.string().trim().min(1).max(100), name: z.string().trim().min(1).max(300), price: z.coerce.number().min(0).max(9_999_999_999) }).safeParse(Object.fromEntries(fd)); if (!p.success) return { error: "This listing has no SKU or name" };
  const lim = await checkLimit(o.orgId, "products", 1); if (lim) return { error: lim };
  const w = await db.warehouse.findFirst({ where: { orgId: o.orgId }, orderBy: [{ isDefault: "desc" }, { id: "asc" }] }); if (!w) return { error: "Add a warehouse first" };
  try { await db.$transaction(async (tx) => { const pr = await tx.product.create({ data: { orgId: o.orgId, sku: p.data.sku, name: p.data.name, price: p.data.price, unitCost: 0 } }); await tx.stockBalance.create({ data: { orgId: o.orgId, productId: pr.id, warehouseId: w.id } }); }); }
  catch (e: any) { return { error: e?.code === "P2002" ? "A product with this SKU already exists (it may be archived)" : "Couldn't add it. Try again" }; }
  revalidatePath("/products"); revalidatePath("/integrations"); return { ok: "Added. Set its cost and GST rate" };
}
