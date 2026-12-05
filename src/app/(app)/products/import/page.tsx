import { Shell } from "@/components/Shell"; import ImportForm from "@/components/ImportForm"; import { ctx } from "@/lib/ctx"; import { db } from "@/lib/db"; import { Err, Panel, ghost } from "@/components/ui"; import ConfirmSubmit from "@/components/ConfirmSubmit"; import { deleteImport } from "./actions";
export const dynamic = "force-dynamic";
export default async function ImportPage({ searchParams }: { searchParams: Promise<{ e?: string; ok?: string }> }) {
  const c = await ctx(), { e, ok } = await searchParams, can = ["OWNER", "INVENTORY_MANAGER"].includes(c.role);
  const runs = can ? await db.auditLog.findMany({ where: { orgId: c.orgId, action: "products.imported" }, orderBy: { createdAt: "desc" }, take: 5 }) : [];
  const left = new Map(await Promise.all(runs.map(async (r) => { const ids = ((r.detail as any)?.ids ?? []) as string[]; return [r.id, ids.length ? await db.product.count({ where: { orgId: c.orgId, id: { in: ids } } }) : 0] as const; })));
  return <Shell title="Import products" active="Products" admin={c.op}><Err e={e} />{ok && <p role="status" className="glass px-4 py-2 text-sm text-brand">{ok.slice(0, 300)}</p>}
    <div className="max-w-2xl space-y-2 text-sm text-ink/70"><p>Upload a CSV with <b>SKU, Name, HSN code, Selling price and Cost price</b>. You can also add <b>GST rate</b> (0, 5, 18 or 40), <b>Reorder at</b> and <b>Opening stock</b>. Common names such as &quot;Item code&quot;, &quot;Product name&quot; and &quot;Purchase price&quot; work too.</p>
      <p>From Excel, use File &gt; Save as &gt; CSV. You&apos;ll see a preview with any problems before anything is saved, and SKUs you already have are skipped.</p>
      <a href="/templates/products.csv" download className="inline-block font-semibold text-brand underline">Download the template</a></div>
    <ImportForm />
    {runs.some((r) => (left.get(r.id) ?? 0) > 0) && <Panel title="Recent imports"><p className="mb-3 text-sm text-ink/70">Imported the wrong file? Delete what it added. Products already used in orders, purchases or stock changes are kept.</p>
      <ul className="divide-y divide-edge/60 text-sm">{runs.filter((r) => (left.get(r.id) ?? 0) > 0).map((r) => <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 py-2.5"><span>{r.createdAt.toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" })}: <b>{left.get(r.id)}</b> product{left.get(r.id) === 1 ? "" : "s"} still here</span>
        <form action={deleteImport}><input type="hidden" name="id" value={r.id} /><ConfirmSubmit message={`Delete the ${left.get(r.id)} products from this import? Products already in use are kept.`} className={`${ghost} text-danger`}>Delete this import</ConfirmSubmit></form></li>)}</ul></Panel>}</Shell>;
}
