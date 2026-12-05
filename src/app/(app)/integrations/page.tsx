import SubmitButton from "@/components/SubmitButton";
import Link from "next/link";
import { Shell } from "@/components/Shell"; import ApiKeyForm from "@/components/ApiKeyForm"; import { Err, Panel, Table, inp, btn, ghost } from "@/components/ui";
import { db } from "@/lib/db"; import { ctx } from "@/lib/ctx"; import { revokeApiKey, addCarrier, deleteCarrier, saveShopify, deleteConnection } from "@/app/actions"; import { encryptionReady } from "@/lib/secrets"; import { amazonApp } from "@/lib/amazon"; import { shopifyApp } from "@/lib/shopify"; import ActionForm from "@/components/ActionForm"; import { connectChannel, syncNow, uploadMeesho } from "./actions";
export const dynamic = "force-dynamic";
export default async function Integrations({ searchParams }: { searchParams: Promise<{ e?: string; ok?: string }> }) {
  const c = await ctx(), { e, ok } = await searchParams;
  if (c.role !== "OWNER") return <Shell title="Integrations"><p className="glass p-6 text-sm text-ink/70">Only the organization owner can manage integrations.</p></Shell>;
  const [keys, cars, conns] = await Promise.all([db.apiKey.findMany({ where: { orgId: c.orgId }, orderBy: { createdAt: "desc" } }), db.carrier.findMany({ where: { orgId: c.orgId }, orderBy: { name: "asc" } }), db.connection.findMany({ where: { orgId: c.orgId } })]);
  const key = encryptionReady(), of = (p: string) => conns.find(x => x.provider === p), sh = of("SHOPIFY"), kp = of("KEEPA"), off = !key;
  return <Shell title="Integrations"><Err e={e} />{ok && <p role="status" className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-2 text-sm">{ok.slice(0, 200)}</p>}
    <p className="max-w-3xl text-sm text-ink/70">Orders come in as drafts once a day, or when you press Sync now. Superpi only reads from your marketplaces: it never changes their stock or prices. Keys are tested first, stored encrypted and never shown again.</p>
    {off && <Err e="Set APP_ENC_KEY on the server to switch connections on." />}
    <section aria-labelledby="sell"><h2 id="sell" className="mb-3 text-lg font-bold">Where you sell</h2>
      <div className="grid gap-4 lg:grid-cols-2">
        <Channel name="Amazon" ch="amazon" conn={of("AMAZON")} note="Orders you ship yourself. Orders Amazon ships (FBA) stay out, because they don't use your own stock. Buyer names and addresses are not read.">
          {amazonApp() && !off && <a href="/api/amazon/connect" className={`${btn} mb-3 inline-block`}>Connect with Amazon</a>}
          {!c.op && !amazonApp() && <p className="text-sm text-ink/70"><span className="soon-light mr-2">Soon</span>One-click Amazon connect isn't ready yet.</p>}
          {c.op && <details><summary className="cursor-pointer text-sm text-brand">{amazonApp() ? "Or use your own keys" : "Connect with your own keys"}</summary><ol className="mt-2 list-decimal space-y-1 pl-5 text-xs text-ink/70"><li>In Seller Central, open Apps and Services, then Develop Apps. Register as a private developer and create an app.</li><li>Press Authorize app to get the refresh token. Copy the client ID and secret too.</li><li>Your seller ID is under Account Info, called Merchant Token.</li><li>Use your own business's keys only. Amazon's private apps may only serve the company that made them.</li></ol>
            <ActionForm action={connectChannel} button="Test and connect" pending="Testing" btnClass={btn} disabled={off} className="mt-3 space-y-2"><input type="hidden" name="provider" value="AMAZON" /><F n="sellerId" l="Seller ID (Merchant Token)" open off={off} /><F n="clientId" l="Client ID" off={off} /><F n="clientSecret" l="Client secret" off={off} /><F n="refreshToken" l="Refresh token" off={off} /></ActionForm></details>}</Channel>
        <Channel name="Flipkart" ch="flipkart" conn={of("FLIPKART")} note="Shipments waiting to be dispatched. Each shipment becomes one order.">
          {!c.op && <p className="text-sm text-ink/70"><span className="soon-light mr-2">Soon</span>One-click Flipkart connect isn't ready yet.</p>}
          {c.op && <details><summary className="cursor-pointer text-sm text-brand">Connect with your own keys</summary><p className="mt-2 text-xs text-ink/70">In Flipkart Seller Hub, open Manage Profile, then Developer Access, and create a self access application. For your own business only. Flipkart closes seller accounts that share these keys with another company.</p>
            <ActionForm action={connectChannel} button="Test and connect" pending="Testing" btnClass={btn} disabled={off} className="mt-3 space-y-2"><input type="hidden" name="provider" value="FLIPKART" /><F n="appId" l="Application ID" off={off} /><F n="appSecret" l="Application secret" off={off} /></ActionForm></details>}</Channel>
        <Channel name="Shopify" ch="shopify" conn={sh} note="Open orders in rupees. Superpi reads orders and products only; buyer names and addresses are not read.">
          {shopifyApp() && !off && <form action="/api/shopify/connect" method="get" className="mb-3 space-y-2"><F n="shop" l="Store address, like mystore.myshopify.com" open off={off} /><button className={btn}>Connect with Shopify</button></form>}
          <details><summary className="cursor-pointer text-sm text-brand">{shopifyApp() ? "Or paste a token from an older custom app" : sh ? "Replace the connection" : "Connect with an older custom app's token"}</summary><p className="mt-2 text-xs text-ink/70">Only for a custom app made in your Shopify admin before Shopify stopped allowing new ones. It needs read access to orders and products.</p><form action={saveShopify} className="mt-3 space-y-2"><F n="shop" l="Store address, like mystore.myshopify.com" open off={off} /><F n="token" l="Admin API access token" off={off} /><SubmitButton className={btn} disabled={off} pendingText="Testing">Test and connect</SubmitButton></form></details></Channel>
        <Channel name="Meesho" ch="meesho" status="Orders file" note="Meesho has no open connection for sellers, so upload its orders file. Only orders still to be shipped come in, and uploading twice never repeats an order.">
          <ActionForm action={uploadMeesho} button="Upload orders" pending="Reading the file" btnClass={btn} className="space-y-2"><label className="block text-sm">Orders file (CSV, up to 1 MB)<input name="file" type="file" accept=".csv,text/csv" required className={`${inp} mt-1`} /></label></ActionForm>
          <details className="mt-3"><summary className="cursor-pointer text-sm text-brand">Where do I get this file?</summary><p className="mt-2 text-xs text-ink/70">In your Meesho supplier panel, open Orders and download the orders file as CSV. It needs the columns Sub Order No, SKU, Quantity and the order status. SKUs must match your products here (TEE, or TEE-M when you keep one per size). If an order has 2 or more of an item, check its price before you confirm it.</p></details>
          <Link href="/orders?channel=meesho" className="mt-3 inline-block text-sm text-brand underline">See Meesho orders</Link></Channel>
      </div></section>
    <section aria-labelledby="research"><h2 id="research" className="mb-3 text-lg font-bold">Product research</h2>
      <Channel name="Keepa" ch="keepa" status={kp ? "Connected" : undefined} note="Adds price history, market value, ratings and units bought per month to Product finder. It works without Amazon. You buy the key from Keepa; Superpi doesn't sell it.">
        <div className="flex flex-wrap items-end gap-3"><ActionForm action={connectChannel} button={kp ? "Replace key" : "Test and connect"} pending="Testing" btnClass={btn} disabled={off} className="flex flex-wrap items-end gap-3"><input type="hidden" name="provider" value="KEEPA" /><F n="key" l="Keepa API key" off={off} /></ActionForm>{kp && <Off p="KEEPA" />}</div></Channel></section>
    <Panel title="API keys"><ApiKeyForm />
      <div className="mt-4"><Table head={["Name","Key","Last used","Status"]} empty="No keys yet." rows={keys.map(k => [k.name, `d2h_live_${k.prefix}_…`, k.lastUsedAt?.toLocaleString("en-IN") ?? "Never", k.revokedAt ? "Revoked" : <form key="r" action={revokeApiKey} className="flex items-center gap-2"><span>Active</span><input type="hidden" name="id" value={k.id} /><SubmitButton className={ghost}>Revoke</SubmitButton></form>])} /></div></Panel>
    <Panel title="Using the API"><pre className="overflow-x-auto rounded-xl bg-navy p-4 text-xs text-white">{`# stock levels (all products, or one SKU)
curl -H "Authorization: Bearer YOUR_KEY" "https://YOUR-SITE/api/v1/stock?sku=TEE-M"

# create a draft order (safe to retry: externalRef is unique)
curl -X POST -H "Authorization: Bearer YOUR_KEY" -H "Content-Type: application/json" \\
  -d '{"externalRef":"AMZ-123","customer":"Asha","lines":[{"sku":"TEE-M","qty":2}]}' \\
  https://YOUR-SITE/api/v1/orders

# order status and tracking
curl -H "Authorization: Bearer YOUR_KEY" "https://YOUR-SITE/api/v1/orders?externalRef=AMZ-123"`}</pre>
      <p className="mt-2 text-xs text-ink/70">Orders arrive as drafts; confirm them here so stock is reserved with all the usual checks. Limit: 60 requests per minute per key. Keep keys secret.</p></Panel>
    <Panel title="Courier tracking links"><p className="mb-3 text-sm text-ink/70">Enter the courier and tracking number on an order after dispatch and you get a "Track shipment" link. Delhivery works out of the box. Add any other courier with its tracking page address, using {"{awb}"} where the number goes.</p>
      <form action={addCarrier} className="grid gap-3 sm:grid-cols-3"><label className="text-sm">Courier name<input name="name" required placeholder="DTDC" className={inp} /></label><label className="text-sm sm:col-span-2">Tracking URL<input name="trackUrl" required placeholder="https://example.com/track?no={awb}" className={inp} /></label><div><SubmitButton className={btn}>Save courier</SubmitButton></div></form>
      {cars.length > 0 && <ul className="mt-3 divide-y divide-edge/70 text-sm">{cars.map(x => <li key={x.id} className="flex items-center justify-between gap-3 py-2"><span className="min-w-0 break-all"><b>{x.name}</b> <span className="text-xs text-ink/70">{x.trackUrl}</span></span><form action={deleteCarrier}><input type="hidden" name="id" value={x.id} /><SubmitButton className={ghost}>Remove</SubmitButton></form></li>)}</ul>}</Panel></Shell>;
}
type C = { config: unknown; lastSyncAt: Date | null; lastError: string | null };
const F = ({ n, l, open, off }: { n: string; l: string; open?: boolean; off: boolean }) => <label className="block text-sm">{l}<input name={n} type={open ? "text" : "password"} required disabled={off} autoComplete="off" spellCheck={false} className={`${inp} mt-1`} /></label>;
const Off = ({ p }: { p: string }) => <form action={deleteConnection}><input type="hidden" name="provider" value={p} /><SubmitButton className={ghost}>Disconnect</SubmitButton></form>;
const MARK: Record<string, string> = { amazon: "bg-[#232F3E] text-[#FF9900]", flipkart: "bg-[#2874F0] text-white", shopify: "bg-[#5E8E3E] text-white", meesho: "bg-[#9F2089] text-white", keepa: "bg-brand text-white" };
function Channel({ name, ch, conn, note, status, children }: { name: string; ch: string; conn?: C; note: string; status?: string; children: React.ReactNode }) {
  const cfg = (conn?.config ?? {}) as { skipped?: unknown[]; shop?: string; sellerId?: string }, stuck = cfg.skipped?.length ?? 0;
  return <div className="glass p-5"><div className="flex items-center gap-3"><span aria-hidden className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl text-lg font-bold ${MARK[ch]}`}>{name[0]}</span><h3 className="flex-1 font-semibold">{name}</h3><span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${conn?.lastError ? "bg-danger/15 text-danger" : conn || status ? "bg-emerald-500/15 text-emerald-800 dark:text-emerald-300" : "bg-ink/10 text-ink/70"}`}>{conn?.lastError ? "Needs attention" : status ?? (conn ? "Connected" : "Not connected")}</span></div>
    <p className="mt-3 text-sm text-ink/70">{note}</p>
    {conn && <><p className="mt-2 text-xs text-ink/70">{cfg.shop ?? cfg.sellerId ?? ""} {conn.lastSyncAt ? `Last sync ${conn.lastSyncAt.toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}` : "Not synced yet"}</p>{conn.lastError && <p className="mt-1 text-sm text-danger">{conn.lastError}</p>}
      {stuck > 0 && <p className="mt-1 text-sm"><Link prefetch={false} href={`/integrations/${ch}`} className="text-brand underline">{stuck} order{stuck === 1 ? "" : "s"} couldn't come in. See why</Link></p>}
      <div className="mt-3 flex flex-wrap items-start gap-2"><ActionForm action={syncNow} button="Sync now" pending="Syncing" btnClass={ghost}><input type="hidden" name="channel" value={ch} /></ActionForm><Link prefetch={false} href={`/integrations/${ch}`} className={ghost}>See products</Link><Link href={`/orders?channel=${ch}`} className={ghost}>See orders</Link><Off p={ch.toUpperCase()} /></div></>}
    <div className="mt-3">{children}</div></div>;
}
