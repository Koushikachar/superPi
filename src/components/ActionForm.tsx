"use client";
import { useActionState, useEffect } from "react"; import { useRouter } from "next/navigation"; import SubmitButton from "./SubmitButton";
type Res = { ok?: string; error?: string; list?: string[] };
/** A form whose server action returns a message. It shows the message right under the button and refreshes the page's data. */
export default function ActionForm({ action, children, button, pending, className = "", btnClass, disabled, inline }: { action: (p: Res, f: FormData) => Promise<Res>; children?: React.ReactNode; button: string; pending?: string; className?: string; btnClass: string; disabled?: boolean; inline?: boolean }) {
  const [r, run] = useActionState(action, {} as Res), router = useRouter();
  useEffect(() => { if (r.ok) router.refresh(); }, [r, router]);
  return <form action={run} className={className}>{children}
    {inline && r.ok ? <span role="status" className="text-sm font-medium text-emerald-700 dark:text-emerald-300">✓ {r.ok}</span> : <SubmitButton className={btnClass} disabled={disabled} pendingText={pending}>{button}</SubmitButton>}
    {!inline && r.ok && <p role="status" className="mt-2 text-sm text-emerald-700 dark:text-emerald-300">{r.ok}</p>}{!inline && r.list?.length ? <ul className="mt-1 space-y-1 text-sm text-danger">{r.list.map((x) => <li key={x}>{x}</li>)}</ul> : null}{r.error && <p role="alert" className="mt-2 text-sm text-danger">{r.error}</p>}</form>;
}
