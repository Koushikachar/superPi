import { OPS } from "./rules"; import { EVENTS } from "./webhooks";
/** A rule suggested by AI, limited to what the rule form accepts. It only fills the form: the person checks it and presses Add rule, which runs the normal checks. */
export type RuleDraft = { name: string; event: string; field: string; op: string; value: string; action: "NOTIFY" | "EMAIL"; template: string };
const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
function clean(j: any): RuleDraft | null {
  const name = str(j?.name, 80), template = str(j?.template, 500); if (!name || !template) return null;
  const event = EVENTS.some(([k]) => k === j.event) ? j.event : "", op = OPS.some(([k]) => k === j.op) ? j.op : "", field = /^\w{1,40}$/.test(str(j.field, 40)) ? str(j.field, 40) : "";
  return { name, event, field: op ? field : "", op: field ? op : "", value: field && op ? str(j.value, 80) : "", action: j.action === "EMAIL" ? "EMAIL" : "NOTIFY", template }; // an email address is never taken from the AI
}
export function parseRuleDraft(text: string): RuleDraft | null { try { return clean(JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1))); } catch { return null; } }
export const encodeDraft = (d: RuleDraft) => JSON.stringify(d);
export const decodeDraft = (s: string | undefined | null): RuleDraft | null => { if (!s || s.length > 2000) return null; try { return clean(JSON.parse(s)); } catch { return null; } };
export const RULE_PROMPT = `You turn a shop owner's sentence into one automation rule for inventory software. Reply with only JSON:
{"name": short rule name, "event": one of ${EVENTS.map(([k]) => k).join(", ")}, "field": a field name or "", "op": one of ${OPS.map(([k]) => k).join(", ")} or "", "value": text or "", "action": "NOTIFY" or "EMAIL", "template": the message, using {{field}} placeholders}
Fields per event: order events have number, status, customer, total. invoice.created has number, order, customer, subtotal, tax, total. payment.received has amount, method, reference. stock.low has sku, name, available, reorderAt. goods.received has accepted, rejected, note.
If the sentence asks for something these events can't do, choose the closest event and say so in the name. Never include an email address.`;
