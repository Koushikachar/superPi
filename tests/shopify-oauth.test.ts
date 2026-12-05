import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"; import { createHmac, randomBytes } from "crypto";
const h = vi.hoisted(() => ({ row: null as any, saved: [] as any[], deleted: [] as any[], role: "OWNER", cookie: "", stolen: false }));
vi.mock("../src/lib/webhooks", () => ({ emitOrder: vi.fn() }));
vi.mock("../src/lib/ctx", () => ({ ctx: async () => ({ role: h.role, orgId: "o1", user: { id: "u1" } }) }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => (h.cookie ? { value: h.cookie } : undefined) }) }));
vi.mock("../src/lib/db", () => ({ db: { auditLog: { create: async () => ({}) }, connection: {
  upsert: async (a: any) => { h.saved.push(a); }, findUnique: async () => h.row,
  updateMany: async ({ where, data }: any) => { if (h.stolen || h.row.secretEnc !== where.secretEnc) return { count: 0 }; h.row = { ...h.row, ...data }; return { count: 1 }; },
  deleteMany: async (a: any) => { h.deleted.push(a.where); return { count: 1 }; } } } }));
import { parseShopify, shopifyToken, verifyShopifyRequest, verifyShopifyWebhook } from "../src/lib/shopify"; import { decrypt, encrypt } from "../src/lib/secrets";
import { GET as callback } from "../src/app/api/shopify/callback/route"; import { GET as connect } from "../src/app/api/shopify/connect/route"; import { GET as install } from "../src/app/api/shopify/install/route"; import { POST as hook } from "../src/app/api/shopify/webhooks/route";
const SECRET = "my super secret key", SHOP = "tea.myshopify.com", now = () => Math.floor(Date.now() / 1000);
const sign = (message: string) => createHmac("sha256", SECRET).update(message).digest("hex");
const cbUrl = (over: Record<string, string> = {}) => { const q: Record<string, string> = { code: "c0de", shop: SHOP, state: "st", timestamp: String(now()), ...over }; const msg = new URLSearchParams(Object.keys(q).sort().map((k) => [k, q[k]])).toString().replace(/\+/g, "%20"); return `https://x.test/api/shopify/callback?${new URLSearchParams({ ...q, hmac: sign(msg) })}`; };
const token = { access_token: "shpat_new", refresh_token: "shprt_new", expires_in: 3600, scope: "read_orders,read_products,read_inventory" };
const reply = (body: unknown, status = 200) => vi.fn(async (_u: any, _i: any) => new Response(JSON.stringify(body), { status }));
beforeEach(() => { h.row = null; h.saved = []; h.deleted = []; h.role = "OWNER"; h.stolen = false; h.cookie = `st|o1|${SHOP}`; vi.stubEnv("SHOPIFY_CLIENT_ID", "cid"); vi.stubEnv("SHOPIFY_CLIENT_SECRET", SECRET); vi.stubEnv("APP_ENC_KEY", randomBytes(32).toString("base64")); vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://x.test"); });
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe("Shopify signatures", () => {
  it("signs the sorted query with %20 for spaces, in hex, whatever order it arrives in", () => {
    const t = now(), mac = sign(`code=some%20code%20goes%20here&shop=the%20shop%20URL&state=some%20nonce&timestamp=${t}`);
    const q = new URLSearchParams({ timestamp: String(t), state: "some nonce", hmac: mac, signature: "ignored", shop: "the shop URL", code: "some code goes here" });
    expect(verifyShopifyRequest(q, SECRET)).toBe(true); expect(verifyShopifyRequest(q, "other")).toBe(false);
    q.set("code", "changed"); expect(verifyShopifyRequest(q, SECRET)).toBe(false); q.delete("hmac"); expect(verifyShopifyRequest(q, SECRET)).toBe(false);
  });
  it("refuses an old request", () => { const t = now() - 200, q = new URLSearchParams({ shop: SHOP, timestamp: String(t), hmac: sign(`shop=${SHOP}&timestamp=${t}`) }); expect(verifyShopifyRequest(q, SECRET)).toBe(false); });
  it("checks webhooks over the raw body in base64", () => { const body = '{"shop_domain":"tea.myshopify.com"}', mac = createHmac("sha256", SECRET).update(body).digest("base64"); expect(verifyShopifyWebhook(body, mac, SECRET)).toBe(true); expect(verifyShopifyWebhook(body + " ", mac, SECRET)).toBe(false); expect(verifyShopifyWebhook(body, null, SECRET)).toBe(false); expect(verifyShopifyWebhook(body, "short", SECRET)).toBe(false); });
});
describe("connecting", () => {
  const where = (r: Response) => decodeURIComponent(r.headers.get("location") ?? "");
  it("sends the owner to their own store with a state cookie", async () => {
    const r = await connect(new Request("https://x.test/api/shopify/connect?shop=https://Tea.myshopify.com/admin")), u = new URL(r.headers.get("location")!);
    expect(u.origin + u.pathname).toBe(`https://${SHOP}/admin/oauth/authorize`); expect(u.searchParams.get("scope")).toBe("read_orders,read_products,read_inventory"); expect(u.searchParams.get("redirect_uri")).toBe("https://x.test/api/shopify/callback");
    expect(r.headers.get("set-cookie")).toMatch(/shp_state=.*HttpOnly/i); expect(r.headers.get("set-cookie")).toContain(u.searchParams.get("state")!);
  });
  it("never redirects anywhere but a Shopify store, and only for the owner", async () => {
    for (const s of ["evil.com", "tea.myshopify.com.evil.com", "a@evil.com", ""]) expect(where(await connect(new Request(`https://x.test/api/shopify/connect?shop=${s}`))), s).toMatch(/^https:\/\/x\.test\/integrations\?e=/);
    h.role = "ACCOUNTANT"; expect(where(await connect(new Request(`https://x.test/api/shopify/connect?shop=${SHOP}`)))).toMatch(/owner/);
  });
  it("saves encrypted expiring tokens", async () => {
    const f = reply(token); vi.stubGlobal("fetch", f); expect(where(await callback(new Request(cbUrl())))).toMatch(/ok=Shopify is connected/);
    expect(f.mock.calls[0][0]).toBe(`https://${SHOP}/admin/oauth/access_token`); expect(String(f.mock.calls[0][1].body)).toContain("expiring=1"); expect(f.mock.calls[0][1].redirect).toBe("error");
    expect(JSON.stringify(h.saved[0])).not.toContain("shpat_new"); expect(JSON.parse(decrypt(h.saved[0].create.secretEnc))).toMatchObject({ access: "shpat_new", refresh: "shprt_new" }); expect(h.saved[0].create.config).toEqual({ shop: SHOP, via: "oauth" });
  });
  it("refuses a wrong state, business, store, signature or permission, and saves nothing", async () => {
    const f = reply(token); vi.stubGlobal("fetch", f);
    for (const [cookie, url] of [["no|o1|" + SHOP, cbUrl()], ["st|other|" + SHOP, cbUrl()], ["st|o1|else.myshopify.com", cbUrl()], ["", cbUrl()], [`st|o1|${SHOP}`, cbUrl() + "0"], ["st|o1|evil.com", cbUrl({ shop: "evil.com" })]]) { h.cookie = cookie; expect(where(await callback(new Request(url)))).toMatch(/\?e=/); }
    expect(f).not.toHaveBeenCalled(); h.cookie = `st|o1|${SHOP}`; vi.stubGlobal("fetch", reply({ ...token, scope: "read_products" })); expect(where(await callback(new Request(cbUrl())))).toMatch(/permission/); expect(h.saved).toEqual([]);
  });
  it("an install from Shopify's side starts sign-in only when signed by Shopify", async () => {
    const t = now(); expect(where(await install(new Request(`https://x.test/api/shopify/install?shop=${SHOP}&timestamp=${t}&hmac=${sign(`shop=${SHOP}&timestamp=${t}`)}`)))).toBe(`https://x.test/api/shopify/connect?shop=${SHOP}`);
    expect(where(await install(new Request(`https://x.test/api/shopify/install?shop=${SHOP}&timestamp=${t}&hmac=00`)))).toMatch(/integrations/);
  });
});
describe("tokens", () => {
  const conn = (secret: string) => (h.row = { id: "c", orgId: "o1", config: { shop: SHOP }, secretEnc: encrypt(secret) });
  const old = JSON.stringify({ access: "shpat_old", refresh: "shprt_old", expiresAt: Date.now() - 1000 });
  it("uses an older pasted token, or one that is still fresh, without calling Shopify", async () => { const f = reply(token); vi.stubGlobal("fetch", f); expect(await shopifyToken(conn("shpat_pasted"))).toBe("shpat_pasted"); expect(await shopifyToken(conn(JSON.stringify({ access: "a", refresh: "r", expiresAt: Date.now() + 3_000_000 })))).toBe("a"); expect(f).not.toHaveBeenCalled(); });
  it("refreshes an expired token and saves the new pair", async () => { const f = reply(token); vi.stubGlobal("fetch", f); expect(await shopifyToken(conn(old))).toBe("shpat_new"); expect(String(f.mock.calls[0][1].body)).toContain("grant_type=refresh_token"); expect(JSON.parse(decrypt(h.row.secretEnc)).refresh).toBe("shprt_new"); });
  it("takes what another request saved first, instead of overwriting it", async () => { const c = { ...conn(old) }; vi.stubGlobal("fetch", vi.fn(async () => { h.row = { ...h.row, secretEnc: encrypt(JSON.stringify({ access: "theirs", refresh: "r2", expiresAt: Date.now() + 3_000_000 })) }; return new Response(JSON.stringify(token)); })); expect(await shopifyToken(c)).toBe("theirs"); });
  it("asks to connect again when Shopify rejects the refresh, without showing secrets", async () => { vi.stubGlobal("fetch", reply({ error: "invalid_request", secret: SECRET }, 401)); await expect(shopifyToken(conn(old))).rejects.toThrow(/^Shopify needs you to connect again/); });
});
describe("privacy", () => {
  const post = (topic: string, body: string, mac = createHmac("sha256", SECRET).update(body).digest("base64")) => hook(new Request("https://x.test/api/shopify/webhooks", { method: "POST", body, headers: { "x-shopify-topic": topic, "x-shopify-hmac-sha256": mac } }));
  it("answers 401 to a bad signature and 200 to Shopify", async () => { expect((await post("shop/redact", "{}", "bad")).status).toBe(401); expect((await post("customers/redact", "{}")).status).toBe(200); expect(h.deleted).toEqual([]); });
  it("shop/redact removes only that store's connection", async () => { expect((await post("shop/redact", JSON.stringify({ shop_domain: SHOP }))).status).toBe(200); expect(h.deleted).toEqual([{ provider: "SHOPIFY", config: { path: ["shop"], equals: SHOP } }]); await post("shop/redact", "{}"); expect(h.deleted).toHaveLength(1); });
  it("imports orders without any buyer details", () => {
    const node = (over: any = {}) => ({ legacyResourceId: "9", name: "#9", currencyCode: "INR", taxesIncluded: true, customer: { firstName: "Asha" }, lineItems: { nodes: [{ sku: " TEE ", currentQuantity: 2, discountedUnitPriceSet: { shopMoney: { amount: "10.50" } } }, { sku: "GONE", currentQuantity: 0, discountedUnitPriceSet: null }], pageInfo: { hasNextPage: false } }, ...over });
    expect(parseShopify({ data: { orders: { nodes: [node()] } } })).toEqual([{ ref: "shopify:9", label: "#9", customer: "Shopify #9", currency: "INR", gstIncluded: true, lines: [{ sku: "TEE", qty: 2, price: 10.5 }] }]);
    expect(parseShopify({ data: { orders: { nodes: [node({ lineItems: { nodes: [], pageInfo: { hasNextPage: true } } })] } } })[0].lines[0].sku).toMatch(/more than/);
    expect(() => parseShopify({ errors: [{ message: "not approved" }] })).toThrow(/permission/);
  });
});
