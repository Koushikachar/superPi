import Link from "next/link"; import { Shell } from "@/components/Shell"; import InvoiceMaker from "@/components/InvoiceMaker";
import { db } from "@/lib/db"; import { ctx } from "@/lib/ctx";
export const dynamic = "force-dynamic";
/** Quick invoice: your business, saved customers and products are filled in. Printed or saved as PDF, not stored (invoices kept in Superpi come from orders). */
export default async function NewInvoice() {
  const c = await ctx(), [org, cs, ps] = await Promise.all([db.organization.findUnique({ where: { id: c.orgId }, select: { name: true, gstin: true, address: true, state: true, alertEmail: true } }),
    db.customer.findMany({ where: { orgId: c.orgId }, orderBy: { name: "asc" }, take: 300, select: { name: true, gstin: true, address: true, state: true, phone: true, email: true } }),
    db.product.findMany({ where: { orgId: c.orgId, archived: false }, orderBy: { name: "asc" }, take: 500, select: { name: true, hsn: true, price: true, taxRate: true } })]);
  const s = (x?: string | null) => x ?? "";
  return <Shell title="Quick invoice"><Link href="/invoices" className="text-sm text-brand underline print:hidden">← All invoices</Link>
    <InvoiceMaker number="QI-001" note="Your business details are already filled in. Pick a customer and products, or type them. This invoice isn't saved in Superpi and doesn't change stock; to keep a GST record, make it from an order. Use your own number series (like QI-001) so it never clashes with Superpi's INV numbers."
      seller={{ name: s(org?.name), gstin: s(org?.gstin), address: s(org?.address), state: s(org?.state), phone: "", email: s(org?.alertEmail) }}
      buyers={cs.map((x) => ({ name: x.name, gstin: s(x.gstin), address: s(x.address), state: s(x.state), phone: s(x.phone), email: s(x.email) }))}
      products={ps.map((p) => ({ name: p.name, hsn: p.hsn, price: Number(p.price), taxRate: p.taxRate }))} /></Shell>;
}
