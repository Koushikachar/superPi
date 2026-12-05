"use client";
import { useEffect, useState, useTransition } from "react"; import { useRouter } from "next/navigation"; import { useToast } from "./Toaster";
type Res = { ok: boolean; error?: string; msg?: string; token?: string };
/** "Select all / Delete selected / Delete all" for a list. Rows carry <input type="checkbox" data-bulk={group} value={id}>; the list is drawn twice
 *  (table on a computer, cards on a phone), so both copies of a row are kept ticked together. */
export default function BulkBar({ group, noun, allText, run, undo }: { group: string; noun: string; allText: string; run: (ids: string[], all?: boolean) => Promise<Res>; undo: (token: string) => Promise<Res> }) {
  const toast = useToast(), router = useRouter(), [busy, start] = useTransition(), [sel, setSel] = useState<string[]>([]), [total, setTotal] = useState(0);
  const boxes = () => [...document.querySelectorAll<HTMLInputElement>(`input[data-bulk="${group}"]`)], read = () => { setSel([...new Set(boxes().filter((b) => b.checked).map((b) => b.value))]); setTotal(new Set(boxes().map((b) => b.value)).size); };
  useEffect(() => {
    const on = (e: Event) => { const t = e.target as HTMLInputElement; if (t?.dataset?.bulk !== group) return; boxes().forEach((b) => { if (b.value === t.value) b.checked = t.checked; }); read(); };
    const mo = new MutationObserver(read); mo.observe(document.querySelector("main") ?? document.body, { childList: true, subtree: true }); read();
    document.addEventListener("change", on); return () => { document.removeEventListener("change", on); mo.disconnect(); };
  }, [group]); // eslint-disable-line react-hooks/exhaustive-deps
  const every = total > 0 && sel.length === total, toggle = () => { boxes().forEach((b) => (b.checked = !every)); read(); };
  const go = (ids: string[], all: boolean, ask: string) => { if (!window.confirm(ask)) return; start(async () => {
    const r = await run(ids, all); if (!r.ok) { toast(r.error ?? "Couldn't delete", { tone: "err" }); return; }
    boxes().forEach((b) => (b.checked = false)); read();
    toast(r.msg ?? "Deleted", { ms: 10000, undo: r.token ? async () => { const b = await undo(r.token!); toast(b.ok ? b.msg ?? "Restored" : b.error ?? "Couldn't restore", { tone: b.ok ? "ok" : "err" }); router.refresh(); } : undefined });
    router.refresh(); }); };
  if (!total) return null;
  return <div className="glass flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3 text-sm">
    <label className="flex items-center gap-2 font-medium"><input type="checkbox" checked={every} onChange={toggle} className="h-4 w-4 accent-brand" />Select all on this page</label>
    <span className="text-ink/65" aria-live="polite">{sel.length ? `${sel.length} selected` : `Tick ${noun} to delete`}</span>
    <span className="flex-1" />
    <button type="button" disabled={busy || !sel.length} onClick={() => go(sel, false, `Delete ${sel.length} ${noun}? You can undo it for a few seconds.`)} className="min-h-10 rounded-xl border border-danger/40 px-3 py-1 font-medium text-danger transition hover:bg-danger/10 disabled:opacity-40">{busy ? "Deleting…" : `Delete selected${sel.length ? ` (${sel.length})` : ""}`}</button>
    <button type="button" disabled={busy} onClick={() => go([], true, `Delete ${allText}? ${noun === "products" ? "Products with orders, purchases or stock changes are kept. " : ""}You can undo it for a few seconds.`)} className="min-h-10 rounded-xl bg-danger/90 px-3 py-1 font-semibold text-white transition hover:bg-danger disabled:opacity-40">Delete all</button>
  </div>;
}
