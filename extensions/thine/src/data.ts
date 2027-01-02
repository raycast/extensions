import { z } from "zod";

export type Kind = "note" | "summary";
export interface Entry {
  id: string;
  title: string;
  when: string;
  excerpt: string;
  provisional?: boolean;
}

const row = z.object({
  id: z.string().min(1),
  title: z.string().nullish(),
  when: z.string().nullish(),
  from: z.string().nullish(),
  start: z.string().nullish(),
  snippet: z.string().nullish(),
  tldr: z.string().nullish(),
  summary: z.string().nullish(),
  provisional: z.boolean().optional(),
});
function entry(r: z.infer<typeof row>): Entry {
  return {
    id: r.id,
    title: r.title?.trim() || "Untitled conversation",
    when: r.when || r.from || r.start || "",
    excerpt: r.snippet || r.tldr || r.summary || "",
    provisional: r.provisional,
  };
}
export function hasHistoryLimit(value: unknown) {
  return z.object({ plan_limit: z.string().min(1) }).safeParse(value).success;
}

export function parseResults(value: unknown, kind: Kind, search: boolean) {
  if (search)
    return z
      .object({ results: z.array(row) })
      .parse(value)
      .results.map(entry);
  if (kind === "note")
    return z
      .object({ notes: z.array(row) })
      .parse(value)
      .notes.map(entry);
  return z
    .object({ days: z.array(z.object({ summaries: z.array(row) })) })
    .parse(value)
    .days.flatMap((d) => d.summaries.map(entry));
}

export function formatWhen(when: string) {
  // new Date() reads a date without a time as UTC midnight, which is the previous day in the Americas.
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(when);
  const date = new Date(dateOnly ? when + "T00:00" : when);
  if (Number.isNaN(+date)) return "";
  return date.toLocaleString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
    ...(dateOnly ? {} : { hour: "numeric", minute: "2-digit" }),
  });
}

export function parseDetail(value: unknown) {
  const v = row.extend({ notes: z.string().nullish(), my_notes: z.string().nullish() }).parse(value);
  return [
    v.provisional ? "Preliminary summary" : "",
    v.tldr,
    v.summary,
    v.notes,
    v.my_notes && "My notes\n" + v.my_notes,
  ]
    .filter(Boolean)
    .join("\n\n");
}

export function lookup(kind: Kind, input: string, limit: number) {
  const query = input.trim();
  if (query) return { name: "search", arguments: { query, type: kind, limit } };
  if (kind === "note") return { name: "list_notes", arguments: { limit } };
  return { name: "get_summaries", arguments: { level: "conversation", brief: true, limit } };
}

// Keep text from recordings literal, including strings resembling remote Markdown images.
export function literal(text: string) {
  return text.replace(/[\\`*_{}[\]()<>#!|~]/g, "\\$&").replace(/\n/g, "  \n");
}
