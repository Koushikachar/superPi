import Link from "next/link";
import { Shell, Stat } from "@/components/Shell"; import AdminTabs from "@/components/AdminTabs"; import { Panel, Table } from "@/components/ui"; import { HBars } from "@/components/research/parts";
import { db } from "@/lib/db"; import { adminGuard } from "@/lib/admin"; import { encryptionReady } from "@/lib/secrets"; import { amazonApp } from "@/lib/amazon"; import { mailConfigured } from "@/lib/mail";
export const dynamic = "force-dynamic";
const REAL = { id: { not: "platform" } }, WEEK = 7 * 864e5;
/** Is the platform working, and are sellers getting value? Counts and connection status only: no seller's products, orders or keys are shown. */
export default async function Health() {
  await adminGuard();
  const [orgs, withProduct, withOrder, withTeam, withChannel, joined, quiet, conns, mail] = await Promise.all([
    db.organization.count({ where: REAL }), db.organization.count({ where: { ...REAL, products: { some: {} } } }), db.organization.count({ where: { ...REAL, orders: { some: {} } } }),
    db.$queryRaw<{ n: bigint }[]>`SELECT COUNT(*) n FROM (SELECT "orgId" FROM "Membership" WHERE "orgId" <> 'platform' GROUP BY "orgId" HAVING COUNT(*) > 1) x`, db.organization.count({ where: { ...REAL, connections: { some: { provider: { in: ["AMAZON", "FLIPKART", "SHOPIFY"] } } } } }),
    db.organization.findMany({ where: { ...REAL, createdAt: { gte: new Date(Date.now() - 8 * WEEK) } }, select: { createdAt: true } }),
    db.organization.findMany({ where: { ...REAL, suspended: false, createdAt: { lt: new Date(Date.now() - WEEK) }, products: { none: {} } }, orderBy: { createdAt: "desc" }, take: 15, select: { id: true, name: true, createdAt: true } }),
    db.connection.findMany({ where: { org: REAL }, orderBy: [{ lastSyncAt: { sort: "asc", nulls: "first" } }], take: 100, select: { id: true, provider: true, lastSyncAt: true, lastError: true, createdAt: true, org: { select: { id: true, name: true } } } }), db.contactMessage.count({ where: { handled: false } })]);
  const weeks = Array.from({ length: 8 }, (_, i) => { const from = Date.now() - (8 - i) * WEEK, n = joined.filter((o) => +o.createdAt >= from && +o.createdAt < from + WEEK).length; return { label: `Week of ${new Date(from).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}`, value: n, text: String(n) }; });
  const pct = (n: number) => `${n} of ${orgs}${orgs ? ` (${Math.round((n / orgs) * 100)}%)` : ""}`, errors = conns.filter((c) => c.lastError).length, stale = conns.filter((c) => c.provider !== "KEEPA" && c.lastSyncAt && Date.now() - +c.lastSyncAt > 2 * 864e5).length;
  const env: [string, boolean, string][] = [["Encrypted key storage", encryptionReady(), "APP_ENC_KEY"], ["Daily job", !!process.env.CRON_SECRET, "CRON_SECRET"], ["Shared rate limits", !!process.env.UPSTASH_REDIS_REST_URL, "UPSTASH_REDIS_REST_URL"], ["One-click Amazon", !!amazonApp(), "AMAZON_APP_ID, AMAZON_LWA_CLIENT_ID, AMAZON_LWA_CLIENT_SECRET"], ["Email sending", mailConfigured(), "SMTP settings"]];
  return <Shell title="Platform health" admin><AdminTabs current="Health" />
    <div className="grid grid-cols-2 gap-3 md:gap-4 xl:grid-cols-4"><Stat label="Connections with errors" value={errors} tone={errors ? "warn" : "brand"} hint={`of ${conns.length} connections`} /><Stat label="Not synced for 2 days" value={stale} tone={stale ? "warn" : "brand"} hint="Check the daily job" /><Stat label="Businesses with no products" value={orgs - withProduct} hint="Signed up but not started" /><Stat label="Messages waiting" value={mail} href="/admin/messages" hint="From the contact form" /></div>
    <div className="grid gap-4 lg:grid-cols-2"><Panel title="How far businesses get"><HBars rows={([["Signed up", orgs], ["Added a product", withProduct], ["Made an order", withOrder], ["Invited a teammate", Number(withTeam[0]?.n ?? 0)], ["Connected a marketplace", withChannel]] as [string, number][]).map(([label, value]) => ({ label, value, text: pct(value) }))} /></Panel><Panel title="New businesses per week"><HBars rows={weeks} /></Panel></div>
    <h2 className="font-semibold">Marketplace connections</h2>
    <Table head={["Business", "Marketplace", "Last sync", "Result"]} empty="No business has connected a marketplace yet." rows={conns.map((x) => [<Link key="n" href={`/admin/orgs/${x.org.id}`} className="font-medium text-brand underline">{x.org.name}</Link>, x.provider, x.provider === "KEEPA" ? "Not needed" : x.lastSyncAt?.toLocaleString("en-IN", { timeZone: "Asia/Kolkata" }) ?? "Never", x.lastError ?? "OK"])} />
    <h2 className="font-semibold">Signed up over a week ago, still no products</h2>
    <Table head={["Business", "Joined"]} empty="Everyone has started." rows={quiet.map((o) => [<Link key="n" href={`/admin/orgs/${o.id}`} className="font-medium text-brand underline">{o.name}</Link>, o.createdAt.toLocaleDateString("en-IN")])} />
    <Panel title="Server settings"><ul className="space-y-2 text-sm">{env.map(([l, on, k]) => <li key={l} className="flex flex-wrap justify-between gap-2"><span>{l}</span><span className={on ? "text-emerald-700 dark:text-emerald-300" : "text-ink/65"}>{on ? "On" : `Off: set ${k}`}</span></li>)}</ul></Panel></Shell>;
}
