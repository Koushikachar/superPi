import Link from "next/link";
import PublicHeader from "@/components/PublicHeader"; import SiteFooter from "@/components/SiteFooter"; import InvoiceMaker from "@/components/InvoiceMaker"; import { pageMeta } from "@/lib/seo";
export const metadata = pageMeta({ title: "Free GST invoice generator · Superpi", absoluteTitle: true, path: "/invoice-generator", description: "Make a GST invoice in a minute: CGST, SGST or IGST worked out for you, amount in words, download as PDF. Free, no sign-up." });
export default function InvoiceGenerator() {
  return <><div className="print:hidden"><PublicHeader /></div>
    <main className="mx-auto max-w-7xl px-4 py-8 md:py-12 print:p-0">
      <div className="mb-6 max-w-2xl print:hidden"><h1 className="text-3xl font-bold tracking-tight md:text-4xl">Free GST invoice generator</h1><p className="mt-2 text-ink/70">Fill in your details, check the preview and download it as a PDF. GST is split into CGST and SGST, or IGST, for you. No sign-up. Want invoices made from your orders and stock automatically? <Link href="/register" className="font-semibold text-brand underline">Try Superpi free</Link>.</p></div>
      <InvoiceMaker note="This invoice is already filled in with sample details, so you can see how it looks. Replace them with your own business, customer and items, then download." /></main>
    <div className="print:hidden"><SiteFooter /></div></>;
}
