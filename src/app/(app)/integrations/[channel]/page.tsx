import { inr } from "@/lib/gst";
import Link from "next/link"; import { notFound } from "next/navigation";
import { Shell } from "@/components/Shell"; import { Err, Panel, Table, ghost } from "@/components/ui"; import ActionForm from "@/components/ActionForm";
import { db } from "@/lib/db"; import { ctx } from "@/lib/ctx"; import { CHANNELS, isChannel, type Skip } from "@/lib/channels"; import { connOf, listingsOf } from "@/lib/connections"; import { stockSnapshot } from "@/lib/stockview"; import { addListing, syncNow } from "../actions";
export const dynamic = "force-dynamic";
const rs = (n: number | null) => (n === null ? "—" : inr(n));
/** Everything on sale on one marketplace, next to what Superpi says you have. */
export default async function ChannelPage({ params, searchParams }: { params: Promise<{ channel: string }>; searchParams: Promise<{ page?: string }> }) {
  const c = await ctx(), { channel } = await params, { page } = await searchParams; if (!isChannel(channel) || channel === "meesho" || c.role !== "OWNER") notFound();
  const name = CHANNELS[channel], conn = await connOf(c.orgId, channel.toUpperCase());
  if (!conn) return <Shell title={`${name} products`}><p className="glass p-6 text-sm text-ink/70">{name} isn't connected yet. <Link href="/integrations" className="text-brand underline">Connect it</Link></p></Shell>;
  let data: Awaited<ReturnType<typeof listingsOf>> = null, err = ""; try { data = await listingsOf(c.orgId, channel, page?.slice(0, 2000)); } catch (e: any) { err = e?.code ? "Something went wrong. Try again" : String(e.message).slice(0, 200); }
  const items = data?.items ?? [], ps = items.length ? await db.product.findMany({ where: { orgId: c.orgId, archived: false, sku: { in: items.map((i) => i.sku) } }, select: { id: true, sku: true, isKit: true, reorderAt: true } }) : [];
  const snap = await stockSnapshot(c.orgId, ps), by = new Map(ps.map((p) => [p.sku, p])), skipped = ((conn.config as any)?.skipped ?? []) as Skip[];
  return <Shell title={`${name} products`}><Link href="/integrations" className="text-sm text-brand underline">← All integrations</Link><Err e={err} />
    <p className="text-sm text-ink/70">Read live from {name}. Superpi only reads: it never changes your {name} stock or prices. Products match by SKU, so use the same SKU in both places.</p>
    <Table head={["Product", "SKU", "Status", `${name} price`, `Stock on ${name}`, "Stock in Superpi"]} empty={err ? "Couldn't load products." : "No products found."} rows={items.map((i) => { const p = by.get(i.sku), mine = p ? snap.get(p.id)?.available ?? 0 : null, over = mine !== null && i.qty !== null && i.qty > mine;
      return [<span key="n" className="flex items-center gap-3">{i.image && /* eslint-disable-next-line @next/next/no-img-element */ <img src={i.image} alt="" width={40} height={40} loading="lazy" referrerPolicy="no-referrer" className="h-10 w-10 shrink-0 rounded-lg bg-white object-contain" />}<span className="line-clamp-2">{i.name}{i.asin && <Link prefetch={false} href={`/research/asin?asin=${i.asin}`} className="ml-2 text-xs text-brand underline">Research</Link>}</span></span>,
        i.sku || "(none)", i.status, rs(i.price), i.qty ?? "Not shared",
        p ? <span key="s">{mine}{over && <b className="ml-2 rounded-full bg-danger/15 px-2 py-0.5 text-xs text-danger">Oversell risk</b>}</span>
          : i.sku ? <ActionForm key="a" action={addListing} button="Add to Superpi" pending="Adding" btnClass={ghost} inline><input type="hidden" name="sku" value={i.sku} /><input type="hidden" name="name" value={i.name.slice(0, 300)} /><input type="hidden" name="price" value={i.price ?? 0} /></ActionForm> : "No SKU"]; })} />
    <nav aria-label="Pages" className="flex gap-3">{page && <Link prefetch={false} href={`/integrations/${channel}`} className={ghost}>First page</Link>}{data?.next && <Link prefetch={false} href={`?page=${encodeURIComponent(data.next)}`} className={ghost}>Next page</Link>}</nav>
    <Panel title="Orders"><div className="flex flex-wrap items-center gap-3"><ActionForm action={syncNow} button="Sync orders now" pending="Syncing" btnClass={ghost}><input type="hidden" name="channel" value={channel} /></ActionForm><Link href={`/orders?channel=${channel}`} className="text-sm text-brand underline">See {name} orders</Link></div>
      {skipped.length > 0 && <><p className="mt-4 text-sm font-medium">These orders couldn't come in on the last sync:</p><ul className="mt-2 space-y-1 text-sm text-ink/75">{skipped.map((s) => <li key={s.label}><b className="text-ink">{s.label}</b>: {s.why}</li>)}</ul><p className="mt-2 text-xs text-ink/65">Add the missing products above, then sync again.</p></>}</Panel></Shell>;
}
