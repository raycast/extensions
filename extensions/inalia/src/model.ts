import { z } from "zod";

export const id = z.string().regex(/^[1-9]\d{0,17}$/);
const number = z.number().int().positive();
const link = z.url({ protocol: /^https$/ });
export const deckUrl = z.url({ protocol: /^https?$/ }).max(255);
export const talk = z
  .object({
    id,
    number,
    title: z.string(),
    description: z.string().nullish(),
    scheduled_at: z.iso.datetime(),
    timezone: z.string().nullish(),
    status: z.enum(["running", "finished", "disabled"]),
    demo_mode: z.boolean(),
    event_name: z.string().nullish(),
    event_location: z.string().nullish(),
    deck_url: z.string().nullish(),
    audience_questions_enabled: z.boolean(),
    live_reactions_enabled: z.boolean(),
    feedback_enabled: z.boolean(),
    urls: z.object({ admin: link, tiny_feedback: link, tiny_overview: link }),
  })
  .transform(({ status, scheduled_at, ...data }) => ({
    ...data,
    state: status,
    scheduled_at: day(new Date(scheduled_at)),
    instant: scheduled_at,
  }));
export type Talk = z.infer<typeof talk>;
export const question = z.object({
  id,
  number,
  tiny_url: link,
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
export function schedule(t: Talk) {
  const date = new Date(t.instant);
  const label = t.scheduled_at === day() ? "Today" : date.toLocaleDateString();
  return `${label} · ${date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}`;
}
export function byTime(a: Talk, b: Talk) {
  return Date.parse(a.instant) - Date.parse(b.instant);
}
// Use the same target in shortcuts, the menu bar and Talk Companion. A talk
// left running on a previous date must not displace today's presentation.
function currentCandidates(talks: Talk[], today: string) {
  const scheduled = talks.filter((t) => t.state !== "finished" && t.scheduled_at === today);
  const live = (scheduled.length ? scheduled : talks).filter((t) => t.state === "running");
  return live.length ? live : scheduled;
}
export function current(talks: Talk[], today = day()) {
  const candidates = currentCandidates(talks, today);
  return candidates.length === 1 ? candidates[0] : undefined;
}
export function groups(talks: Talk[], today = day()) {
  const sorted = [...talks].sort(byTime);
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
export function companionTalk(talks: Talk[], today = day()) {
  const active = currentCandidates(talks, today);
  if (active.length) return active.length === 1 ? active[0] : "multiple";
  const [, upcoming, previous] = groups(talks, today);
  const finished = previous.items.filter((t) => t.scheduled_at === today);
  if (finished.length) return finished.length === 1 ? finished[0] : "multiple";
  const [next, second] = upcoming.items;
  return next && next.scheduled_at === second?.scheduled_at ? "multiple" : next;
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
