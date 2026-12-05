"use client";
import Script from "next/script"; import { useEffect, useRef, useState } from "react";
type TS = { render: (el: HTMLElement, o: Record<string, unknown>) => string; reset: (id: string) => void; remove: (id: string) => void; getResponse: (id: string) => string | undefined };
declare global { interface Window { turnstile?: TS } }
/** Cloudflare Turnstile, drawn by hand. The automatic mode only scans the page when its script first loads, so after moving between
 *  sign-in and sign-up inside the app the check never appeared and every attempt failed. A token also works only once, so it is renewed after each send.
 *  The form is held back until the check is done. Renders nothing until NEXT_PUBLIC_TURNSTILE_SITE_KEY is set; the token is verified on the server in actions.ts. */
export default function Turnstile() {
  const key = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY, box = useRef<HTMLDivElement>(null), [wait, setWait] = useState(false), [failed, setFailed] = useState(false);
  useEffect(() => {
    const el = box.current; if (!key || !el) return;
    let id: string | undefined, timer: ReturnType<typeof setTimeout> | undefined;
    const draw = () => { if (!window.turnstile) { timer = setTimeout(draw, 150); return; }
      id = window.turnstile.render(el, { sitekey: key, callback: () => { setWait(false); setFailed(false); }, "error-callback": () => { setFailed(true); }, "expired-callback": () => id && window.turnstile?.reset(id) }); };
    draw();
    const form = el.closest("form"), onSubmit = (e: SubmitEvent) => {
      if (!id || !window.turnstile?.getResponse(id)) { e.preventDefault(); e.stopImmediatePropagation(); setWait(true); return; }
      setTimeout(() => id && window.turnstile?.reset(id), 0); // the form data is already taken; get a fresh token for the next try
    };
    form?.addEventListener("submit", onSubmit, true);
    return () => { clearTimeout(timer); form?.removeEventListener("submit", onSubmit, true); if (id) window.turnstile?.remove(id); };
  }, [key]);
  if (!key) return null;
  return <><Script src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit" strategy="afterInteractive" />
    <div ref={box} className="min-h-[65px] max-w-full overflow-hidden" />
    {failed ? <p role="alert" className="text-sm text-danger">The security check didn&apos;t work. Reload the page, or turn off an ad blocker or VPN for this site.</p>
      : wait && <p role="status" className="text-sm text-ink/75">Please finish the security check above, then press the button again.</p>}</>;
}
