import { redirect } from "next/navigation";
/** The invoice generator needs an account: signed-in people go straight to it, others are asked to sign in first. */
export default function InvoiceGenerator() { redirect("/invoices/new"); }
