"use client";
import { useRouter } from "next/navigation"; import { useTransition } from "react"; import { useToast } from "./Toaster";
type Res = { ok: boolean; error?: string; msg?: string; token?: string };
/** Delete with a quick "are you sure", then a toast with Undo for 7 seconds. `then` is where to go afterwards (a page that no longer exists). */
export default function DeleteUndo({ id, label = "Delete", confirm, run, undo, then, className }: { id: string; label?: string; confirm: string; run: (id: string) => Promise<Res>; undo: (token: string) => Promise<Res>; then?: string; className: string }) {
  const toast = useToast(), router = useRouter(), [pending, start] = useTransition();
  return <button type="button" disabled={pending} className={`${className} text-danger`} onClick={() => { if (!window.confirm(confirm)) return; start(async () => {
    const r = await run(id); if (!r.ok) { toast(r.error ?? "Couldn't delete that", { tone: "err" }); return; }
    toast(r.msg ?? "Deleted", { undo: r.token ? async () => { const b = await undo(r.token!); toast(b.ok ? b.msg ?? "Restored" : b.error ?? "Couldn't restore", { tone: b.ok ? "ok" : "err" }); router.refresh(); } : undefined });
    if (then) router.push(then); else router.refresh();
  }); }}>{pending ? "Deleting…" : label}</button>;
}
