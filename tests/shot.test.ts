import { describe, it, expect, vi, afterEach } from "vitest";
import { imageType, parseShot, readShot } from "../src/lib/shot";
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), JPG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0]), WEBP = new TextEncoder().encode("RIFF0000WEBPVP8 ");
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });
describe("reading a product screenshot", () => {
  it("trusts the file's first bytes, not its name", () => { expect([PNG, JPG, WEBP].map(imageType)).toEqual(["image/png", "image/jpeg", "image/webp"]); for (const s of ["<svg onload=x>", "GIF89a", "", "RIFF0000WAVE"]) expect(imageType(new TextEncoder().encode(s)), s).toBeNull(); });
  it("reads the AI's answer, fenced or not, with rupee signs and commas", () => {
    expect(parseShot('```json\n{"marketplace":"Flipkart","title":" Tee ","price":"₹1,249","mrp":"Rs. 2,000","rating":"4.3 out of 5","ratings":"2,310 ratings"}\n```')).toEqual({ marketplace: "flipkart", title: "Tee", price: 1249, mrp: 2000, rating: 4.3, ratings: 2310 });
    expect(parseShot('Here you go: {"marketplace":"meesho","price":499.5}')).toMatchObject({ marketplace: "meesho", price: 499.5, mrp: null, rating: null });
  });
  it("leaves out anything missing or impossible instead of guessing", () => {
    expect(parseShot('{"marketplace":"ebay","title":null,"price":-5,"mrp":"not shown","rating":9,"ratings":1.5}')).toBeNull();
    expect(parseShot('{"title":"Only a name","price":"₹499 - ₹899","rating":"43"}')).toEqual({ marketplace: "other", title: "Only a name", price: null, mrp: null, rating: null, ratings: null });
    for (const s of ["", "I can't read that", "[1,2]", "{bad json}"]) expect(parseShot(s), s).toBeNull();
    expect(parseShot(`{"title":"${"x".repeat(900)}"}`)!.title).toHaveLength(300);
  });
  it("sends the picture to Gemini only, even when other AIs are set up", async () => {
    vi.stubEnv("GEMINI_API_KEY", "gem"); vi.stubEnv("GROQ_API_KEY", "groq"); vi.stubEnv("AI_PROVIDER", "groq");
    const calls: any[] = []; vi.stubGlobal("fetch", vi.fn(async (u: string, i: any) => { calls.push([String(u), JSON.parse(i.body), i]); return new Response(JSON.stringify({ choices: [{ message: { content: '{"marketplace":"amazon","price":799}' } }] })); }));
    expect(await readShot("image/png", PNG)).toMatchObject({ price: 799 });
    expect(calls).toHaveLength(1); expect(calls[0][0]).toMatch(/^https:\/\/generativelanguage\.googleapis\.com\//); expect(calls[0][2].redirect).toBe("error");
    expect(calls[0][1].messages[0].content[1].image_url.url).toBe(`data:image/png;base64,${Buffer.from(PNG).toString("base64")}`);
  });
  it("says what is wrong without repeating the AI's reply", async () => {
    vi.stubEnv("GEMINI_API_KEY", ""); await expect(readShot("image/png", PNG)).rejects.toThrow(/GEMINI_API_KEY/);
    vi.stubEnv("GEMINI_API_KEY", "gem"); vi.stubGlobal("fetch", vi.fn(async () => new Response("secret detail", { status: 429 }))); await expect(readShot("image/png", PNG)).rejects.toThrow(/free .*limit/i);
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ choices: [{ message: { content: "secret detail" } }] })))); await expect(readShot("image/png", PNG)).rejects.toThrow(/^Couldn't find a price/);
  });
});
