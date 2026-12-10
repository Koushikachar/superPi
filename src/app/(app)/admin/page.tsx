import Link from "next/link";
import { Shell, Stat } from "@/components/Shell"; import AdminTabs from "@/components/AdminTabs"; import { Table } from "@/components/ui";
import { db } from "@/lib/db"; import { adminGuard } from "@/lib/admin";
export const dynamic = "force-dynamic";
const REAL = { id: { not: "platform" } };
export default async function Admin() {
  await adminGuard();
  const since = new Date(Date.now() - 7 * 864e5), month = new Date(Date.now() - 30 * 864e5), rs = (n: unknown) => `₹${Math.round(Number(n ?? 0)).toLocaleString("en-IN")}`;
  const [orgs, susp, users, orders, products, newOrgs, newUsers, recent, audit] = await Promise.all([
    db.organization.count({ where: REAL }), db.organization.count({ where: { suspended: true } }), db.user.count(), db.order.count(), db.product.count(),
    db.organization.count({ where: { ...REAL, createdAt: { gte: since } } }), db.user.count({ where: { createdAt: { gte: since } } }),
    db.organization.findMany({ where: REAL, orderBy: { createdAt: "desc" }, take: 5, include: { _count: { select: { members: true } } } }),
    db.auditLog.findMany({ orderBy: { createdAt: "desc" }, take: 12 })]);
  const [billed, billed30, orders30, active, invoices] = await Promise.all([db.invoice.aggregate({ _sum: { total: true } }), db.invoice.aggregate({ where: { createdAt: { gte: month } }, _sum: { total: true } }), db.order.count({ where: { createdAt: { gte: month } } }),
    db.auditLog.groupBy({ by: ["orgId"], where: { createdAt: { gte: since }, orgId: { not: null } } }), db.invoice.count()]);
  const ids = [...new Set(audit.flatMap((a) => (a.orgId ? [a.orgId] : [])))], aids = [...new Set(audit.map((a) => a.actorId))];
  const [onames, actors] = await Promise.all([db.organization.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } }), db.user.findMany({ where: { id: { in: aids } }, select: { id: true, email: true } })]);
  const oname = new Map(onames.map((o) => [o.id, o.name])), who = new Map(actors.map((u) => [u.id, u.email]));
  return <Shell title="Platform admin" active="Admin" admin><AdminTabs current="Overview" />
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <Stat label="Organizations" value={orgs} hint={`${newOrgs} new in 7 days`} /><Stat label="Users" value={users} hint={`${newUsers} new in 7 days`} />
      <Stat label="Suspended orgs" value={susp} tone="warn" /><Stat label="Orders · Products" value={`${orders} · ${products}`} hint="Across all organizations" />
      <Stat label="Active businesses" value={active.length} hint="Did something in the last 7 days" /><Stat label="Orders, last 30 days" value={orders30} /><Stat label="Invoiced, last 30 days" value={rs(billed30._sum.total)} /><Stat label="Invoiced, all time" value={rs(billed._sum.total)} hint={`${invoices} invoices`} /></div>
    <h2 className="font-semibold">Newest organizations</h2>
    <Table head={["Name","Members","Joined"]} empty="No organizations yet." rows={recent.map(o => [<Link key="n" href={`/admin/orgs/${o.id}`} className="font-medium text-brand underline">{o.name}</Link>, o._count.members, o.createdAt.toLocaleDateString("en-IN")])} />
    <h2 className="font-semibold">Recent privileged actions</h2>
    <Table head={["Action","Business","By","When"]} empty="Nothing recorded yet." rows={audit.map(a => [a.action.replace(/[._]/g, " "), a.orgId ? oname.get(a.orgId) ?? "Removed business" : "Platform", who.get(a.actorId) ?? (a.actorId === "automation" ? "Automation" : "System"), a.createdAt.toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })])} /></Shell>;
}
