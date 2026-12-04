"use server";
import { ctx } from "@/lib/ctx"; import { aiAllowed } from "@/lib/ratelimit"; import { imageType, readShot, SHOT_MAX, type Shot } from "@/lib/shot";
export type ShotRes = { shot?: Shot; id?: number; error?: string };
export async function readScreenshot(_: ShotRes, fd: FormData): Promise<ShotRes> {
  const c = await ctx(), f = fd.get("shot");
  if (!(f instanceof File) || !f.size) return { error: "Choose a screenshot" }; if (f.size > SHOT_MAX) return { error: "The picture is larger than 4 MB" };
  const bytes = new Uint8Array(await f.arrayBuffer()), type = imageType(bytes); if (!type) return { error: "Upload a PNG, JPG or WebP picture" };
  if (!(await aiAllowed(c.orgId))) return { error: "You've used the AI a lot in a short time. Try again later" };
  try { return { shot: await readShot(type, bytes), id: Date.now() }; } catch (e: any) { return { error: String(e?.message ?? "Couldn't read it").slice(0, 160) }; }
}
