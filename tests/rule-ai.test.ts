import { describe, it, expect } from "vitest"; import { readFileSync, existsSync } from "fs";
import { parseRuleDraft, encodeDraft, decodeDraft } from "../src/lib/rule-ai";
describe("AI rule drafts", () => {
  it("keeps only values the rule form accepts", () => {
    expect(parseRuleDraft('```json\n{"name":"Big order alert","event":"order.created","field":"total","op":"gt","value":"10000","action":"NOTIFY","template":"Order {{number}} is worth {{total}}"}\n```')).toEqual({ name: "Big order alert", event: "order.created", field: "total", op: "gt", value: "10000", action: "NOTIFY", template: "Order {{number}} is worth {{total}}" });
  });
  it("drops anything unknown, so the person fills it in", () => {
    expect(parseRuleDraft('{"name":"x","event":"order.exploded","field":"rm -rf","op":"like","action":"SMS","template":"hi"}')).toEqual({ name: "x", event: "", field: "", op: "", value: "", action: "NOTIFY", template: "hi" });
    expect(parseRuleDraft("Sorry, I can't")).toBeNull(); expect(parseRuleDraft('{"name":5}')).toBeNull();
  });
  it("never invents an email address to send to", () => expect(parseRuleDraft('{"name":"a","event":"stock.low","action":"EMAIL","target":"someone@else.com","template":"t"}')).not.toHaveProperty("target"));
  it("survives the trip through the address bar, and refuses a tampered one", () => {
    const d = parseRuleDraft('{"name":"Low stock","event":"stock.low","action":"NOTIFY","template":"{{name}} is low"}')!;
    expect(decodeDraft(encodeDraft(d))).toEqual(d); expect(decodeDraft("not-json")).toBeNull(); expect(decodeDraft(encodeDraft({ ...d, event: "evil" } as any))?.event).toBe("");
  });
  it("Automations is switched on; Webhooks is still on the way", () => { expect(existsSync("src/app/(app)/automations/layout.tsx")).toBe(false); expect(readFileSync("src/app/(app)/webhooks/layout.tsx", "utf8")).toMatch(/ComingSoon/); });
});
