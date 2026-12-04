import { NextResponse } from "next/server"; import { randomBytes } from "crypto";
import { ctx } from "@/lib/ctx"; import { amazonApp } from "@/lib/amazon"; import { encryptionReady } from "@/lib/secrets";
export const dynamic = "force-dynamic";
const back = (req: Request, e: string) => NextResponse.redirect(new URL(`/integrations?e=${encodeURIComponent(e)}`, req.url));
/** Step 1 of one-click Amazon: send the owner to Amazon's consent page with a random, single-use state tied to their business. */
export async function GET(req: Request) {
  const c = await ctx(), app = amazonApp(); if (c.role !== "OWNER") return back(req, "Only the owner can manage integrations");
  if (!app || !encryptionReady()) return back(req, "One-click Amazon isn't set up yet. Use the key form instead");
  const state = randomBytes(24).toString("hex"), u = new URL("https://sellercentral.amazon.in/apps/authorize/consent"); u.searchParams.set("application_id", app.id); u.searchParams.set("state", state); if (process.env.AMAZON_APP_BETA === "1") u.searchParams.set("version", "beta"); // an app Amazon hasn't published yet
  const res = NextResponse.redirect(u); res.cookies.set("amz_state", `${state}.${c.orgId}`, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/api/amazon", maxAge: 900 }); return res;
}
