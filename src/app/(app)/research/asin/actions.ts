"use server";
import { revalidatePath } from "next/cache"; import { z } from "zod"; import { db } from "@/lib/db"; import { ctx } from "@/lib/ctx"; import { readAsin } from "@/lib/scout"; import { WATCH_MAX } from "@/lib/connections";
type Res = { ok?: string; error?: string };
const image = z.string().url().max(500).startsWith("https://m.media-amazon.com/").optional().catch(undefined);
export async function watchAsin(_: Res, fd: FormData): Promise<Res> {
  const c = await ctx(); if (c.role !== "OWNER") return { error: "Only the owner can watch products" }; const asin = readAsin(fd.get("asin")); if (!asin) return { error: "That isn't an ASIN" };
  const title = String(fd.get("title") ?? "").trim().slice(0, 300) || asin, cost = z.coerce.number().positive().max(9_999_999).safeParse(fd.get("cost"));
  try {
    const n = await db.watchedAsin.count({ where: { orgId: c.orgId, NOT: { asin } } }); if (n >= WATCH_MAX) return { error: `You can watch up to ${WATCH_MAX} products. Remove one first` };
    const data = { title, imageUrl: image.parse(fd.get("image") ?? undefined) ?? null, ...(cost.success ? { cost: cost.data } : {}) };
    const w = await db.watchedAsin.upsert({ where: { orgId_asin: { orgId: c.orgId, asin } }, update: data, create: { orgId: c.orgId, asin, ...data } });
    const price = z.coerce.number().positive().max(9_999_999).safeParse(fd.get("price")); // today's price, so the chart starts now
    if (price.success) await db.asinPrice.createMany({ data: [{ watchId: w.id, day: new Date(new Date().toISOString().slice(0, 10)), price: price.data }], skipDuplicates: true });
  } catch (e: any) { return { error: e?.code === "P2021" ? "The watchlist isn't switched on yet" : "Couldn't save it. Try again" }; }
  revalidatePath("/research/asin"); return { ok: "Watching" };
}
export async function unwatchAsin(_: Res, fd: FormData): Promise<Res> { const c = await ctx(); if (c.role !== "OWNER") return { error: "Only the owner can change this" }; await db.watchedAsin.deleteMany({ where: { orgId: c.orgId, id: String(fd.get("id")) } }); revalidatePath("/research/asin"); return { ok: "Removed" }; }
