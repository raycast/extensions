import { z } from "zod";
import Sqids from "sqids";

const id = z.number().int().positive();
const link = z.url({ protocol: /^https$/ });
export const talk = z.object({
  id,
  number: id,
  title: z.string(),
  scheduled_at: z.string(),
  state: z.enum(["running", "finished", "disabled"]),
  demo_mode: z.boolean(),
  event_name: z.string().nullish(),
  event_location: z.string().nullish(),
  deck_url: z.string().nullish(),
  audience_questions_enabled: z.boolean(),
  live_reactions_enabled: z.boolean(),
  feedback_enabled: z.boolean(),
  urls: z.object({ admin: link, tiny_feedback: link, tiny_overview: link }),
});
export type Talk = z.infer<typeof talk>;
export const question = z.object({
  id,
  number: id,
  question: z.string(),
  type: z.string(),
  options: z
    .object({ choices: z.array(z.object({ value: z.string(), text: z.string() })).optional() })
    .optional(),
});
export type Question = z.infer<typeof question>;
export const audience = z.object({
  id,
  question: z.string(),
  votes_count: z.number(),
  highlighted: z.boolean(),
});
export const feedback = z.object({ message: z.string() });
export const reaction = z.object({ emoji: z.string(), description: z.string(), count: z.number() });
export const answer = z.object({ value: z.unknown() });
export function day(date = new Date()) {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
}
export function current(talks: Talk[], today = day()) {
  const live = talks.filter((t) => t.state === "running");
  const candidates = live.length
    ? live
    : talks.filter((t) => t.state === "disabled" && t.scheduled_at.startsWith(today));
  return candidates.length === 1 ? candidates[0] : undefined;
}
export function menuBarTalk(talks: Talk[], today = day()) {
  const scheduled = talks.filter((t) => t.state !== "finished" && t.scheduled_at.startsWith(today));
  return current(scheduled.length ? scheduled : talks, today);
}
export function groups(talks: Talk[], today = day()) {
  const sorted = [...talks].sort((a, b) => a.scheduled_at.localeCompare(b.scheduled_at));
  return [
    { title: "Live", items: sorted.filter((t) => t.state === "running") },
    {
      title: "Upcoming",
      items: sorted.filter((t) => t.state === "disabled" && t.scheduled_at.slice(0, 10) >= today),
    },
    {
      title: "Previous",
      items: sorted
        .filter(
          (t) => t.state === "finished" || (t.state === "disabled" && t.scheduled_at.slice(0, 10) < today),
        )
        .reverse(),
    },
  ];
}
export function promptError(prompt: string) {
  const length = prompt.trim().length;
  if (!length || length > 255) return "Enter a question of 1–255 characters.";
}
function parseChoices(options: string) {
  return options
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean);
}
export function choicesError(options: string) {
  const choices = parseChoices(options);
  if (choices.length < 2 || new Set(choices).size !== choices.length)
    return "Enter at least two distinct choices, one per line.";
}
export function pollInput(prompt: string, type: string, options: string) {
  const error = promptError(prompt) ?? (type.endsWith("select") ? choicesError(options) : undefined);
  if (error) throw new Error(error);
  const question = prompt.trim();
  if (type === "text") return { question, type };
  const choices = type === "yes" ? ["Yes", "No"] : parseChoices(options);
  return { question, type: type === "yes" ? "single_select" : type, choices };
}
const codes = new Sqids({ minLength: 6 });
export function pollLink(t: Talk, q: Question) {
  const url = new URL(t.urls.tiny_overview);
  if (url.pathname !== `/o/${codes.encode([t.id])}`)
    throw new Error("Short link format changed. Open the dashboard instead.");
  return new URL(`/q/${codes.encode([q.id])}`, url).href;
}
export function counts(values: unknown[], words = false) {
  const result = new Map<string, number>();
  for (const value of values.flat()) {
    const entries = words
      ? (String(value)
          .toLowerCase()
          .match(/[\p{L}\p{N}]+/gu) ?? [])
      : [String(value)];
    for (const key of entries) result.set(key, (result.get(key) ?? 0) + 1);
  }
  return [...result].sort((a, b) => b[1] - a[1]);
}
export function escapeText(text: string) {
  return text.replace(/[\\`*_{}[\]()#+.!|<>~-]/g, "\\$&");
}
export function readResult(payload: unknown) {
  const response = z
    .object({
      error: z.object({ message: z.string() }).optional(),
      result: z
        .object({
          isError: z.boolean().optional(),
          content: z.array(z.object({ text: z.string().optional() })).optional(),
          structuredContent: z.unknown().optional(),
        })
        .optional(),
    })
    .parse(payload);
  if (!response.result || response.result.isError)
    throw new Error(
      response.error?.message ?? response.result?.content?.[0]?.text ?? "Inalia declined the request.",
    );
  return response.result.structuredContent ?? JSON.parse(response.result.content?.[0]?.text ?? "{}");
}
