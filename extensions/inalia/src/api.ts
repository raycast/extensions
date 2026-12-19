import { z } from "zod";
import { access } from "./auth";
import { answer, audience, feedback, question, reaction, readResult, talk, Talk } from "./model";

export async function call(name: string, args: Record<string, unknown>, interactive = true) {
  const token = await access(interactive);
  const response = await fetch("https://mcp.inalia.app/mcp", {
    method: "POST",
    redirect: "error",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      "MCP-Protocol-Version": "2025-06-18",
    },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
    signal: AbortSignal.timeout(20000),
  });
  if (!response.ok)
    throw new Error(
      response.status === 401
        ? "Sign out and reconnect Inalia."
        : response.status === 403
          ? "Check your Inalia access and permissions."
          : `Inalia returned HTTP ${response.status}`,
    );
  return readResult(await response.json());
}
const pagination = z.object({ last_page: z.number(), total: z.number() });
async function pages<T>(
  name: string,
  args: Record<string, unknown>,
  key: string,
  schema: z.ZodType<T>,
  interactive = true,
) {
  const items: T[] = [];
  for (let page = 1; ; page++) {
    const result = await call(name, { ...args, page, per_page: 100 }, interactive);
    items.push(...z.array(schema).parse(result[key]));
    if (page >= pagination.parse(result.pagination).last_page) return items;
  }
}
export const talks = (interactive = true) =>
  pages(
    "query_talks",
    {
      action: "list",
      include: [
        "urls",
        "demo_mode",
        "event_name",
        "event_location",
        "deck_url",
        "live_reactions_enabled",
        "audience_questions_enabled",
        "feedback_enabled",
      ],
    },
    "talks",
    talk,
    interactive,
  );
export async function getTalk(id: number) {
  const result = await call("query_talks", { action: "get", talk_id: id });
  return talk.parse(result.talk);
}
export const questions = (id: number) =>
  pages("query_questions", { action: "list", talk_id: id }, "questions", question);
export const inbox = (id: number) =>
  pages("query_results", { action: "audience_questions", talk_id: id }, "items", audience);
export const messages = (id: number) =>
  pages("query_results", { action: "feedback_messages", talk_id: id }, "items", feedback);
export const answers = (id: number, q: number) =>
  pages("query_results", { action: "answers", talk_id: id, question_id: q }, "items", answer);
export async function reactions(id: number, interactive = true) {
  return reaction
    .array()
    .parse(
      (await call("query_results", { action: "feedback_reactions", talk_id: id }, interactive)).reactions,
    );
}
export async function total(id: number, action: string) {
  return pagination.parse(
    (await call("query_results", { action, talk_id: id, per_page: 1 }, false)).pagination,
  ).total;
}
export function control(t: Talk, action: string, audience_question_id?: number) {
  return call("manage_presentation", { talk_id: t.id, action, audience_question_id });
}
