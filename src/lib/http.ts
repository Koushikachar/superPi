/** One way to call a marketplace: no redirects, 15 s limit, and errors a seller can act on. Never puts a token or a response body in the error. */
export async function callJson(who: string, url: string, init: RequestInit = {}): Promise<any> {
  const r = await fetch(url, { ...init, signal: AbortSignal.timeout(15000), redirect: "error", cache: "no-store" }).catch(() => null);
  if (!r) throw new Error(`Couldn't reach ${who}. Try again in a minute`);
  if (r.status === 401 || r.status === 403) throw new Error(`${who} refused access. Check the keys and the permissions on your app`);
  if (r.status === 429) throw new Error(`${who} is limiting requests right now. Wait a few minutes and try again`);
  if (r.status === 404) throw new Error(`${who} couldn't find that`);
  if (!r.ok) throw new Error(`${who} answered HTTP ${r.status}`);
  return r.json().catch(() => { throw new Error(`${who} sent an answer Superpi couldn't read`); });
}
