import { NextResponse } from "next/server"; import { randomBytes } from "crypto";
import { ctx } from "@/lib/ctx"; import { amazonApp, amazonCallback } from "@/lib/amazon";
export const dynamic = "force-dynamic";
/** The "log-in URI" Amazon calls in the middle of connecting. The owner is already signed in here, so we start a fresh state and send them back to Amazon. */
export async function GET(req: Request) {
  const u = new URL(req.url), c = await ctx(), to = amazonCallback(u.searchParams.get("amazon_callback_uri")), bad = (m: string) => NextResponse.redirect(new URL(`/integrations?e=${encodeURIComponent(m)}`, req.url));
  if (c.role !== "OWNER") return bad("Only the owner can manage integrations"); if (!to || !amazonApp()) return bad("Amazon didn't finish connecting. Try again");
  const state = randomBytes(24).toString("hex"), site = (process.env.NEXT_PUBLIC_SITE_URL ?? "").trim().replace(/\/$/, "") || u.origin;
  to.searchParams.set("redirect_uri", `${site}/api/amazon/callback`); to.searchParams.set("amazon_state", u.searchParams.get("amazon_state") ?? ""); to.searchParams.set("state", state); if (process.env.AMAZON_APP_BETA === "1") to.searchParams.set("version", "beta");
  const res = NextResponse.redirect(to); res.headers.set("Referrer-Policy", "no-referrer"); res.cookies.set("amz_state", `${state}.${c.orgId}`, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/api/amazon", maxAge: 900 }); return res;
}
