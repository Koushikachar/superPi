"use server";
import { redirect } from "next/navigation";
import { ctx } from "@/lib/ctx"; import { complete, AiError } from "@/lib/ai"; import { aiAllowed } from "@/lib/ratelimit"; import { RULE_PROMPT, encodeDraft, parseRuleDraft } from "@/lib/rule-ai";
const back = (k: string, v: string): never => redirect(`/automations?${k}=${encodeURIComponent(v)}`);
/** Free AI turns a sentence into a filled-in rule form. Nothing is saved here: the owner checks the form and presses Add rule. */
export async function draftRule(fd: FormData) {
  const c = await ctx(); if (c.role !== "OWNER") back("e", "Only the owner can manage automation rules");
  const text = String(fd.get("ask") ?? "").trim().slice(0, 400); if (text.length < 5) back("e", "Describe the rule in a sentence");
  if (!(await aiAllowed(c.orgId))) back("e", "You've used the AI a lot in a short time. Try again later");
  let draft = null; try { draft = parseRuleDraft((await complete([{ role: "system", content: RULE_PROMPT }, { role: "user", content: text }], { temperature: 0, maxTokens: 300, role: "product" })).content ?? ""); }
  catch (e) { back("e", e instanceof AiError ? e.message : "The AI couldn't answer. Try again"); }
  if (!draft) back("e", "The AI couldn't turn that into a rule. Try saying when it should happen and what to do");
  back("d", encodeDraft(draft!));
}
