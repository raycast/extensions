import { z } from "zod";
import { access, rejectAccess } from "./auth";
import { answer, audience, feedback, id, pollInput, question, reaction, talk, Talk } from "./model";

function send(token: string, path: string, method: string, body?: object, timeout = 20000) {
  return fetch(`https://api.inalia.app/v1/${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/json",
      "Content-Type": "application/json",
      "X-Inalia-Client": "raycast",
    },
    body: JSON.stringify(body),
    redirect: "error",
    signal: AbortSignal.timeout(timeout),
  });
}

async function request(path: string, method = "GET", body?: object) {
  const token = await access();
  const response = await send(token, path, method, body).catch((error) => {
    if (method !== "GET") {
      const view = path.includes("questions") ? "Browse Questions" : "Search Talks";
      throw new Error(`Could not confirm the change. Check ${view} before trying again.`, { cause: error });
    }
    throw error;
  });
  if (response.status === 401) return rejectAccess(token);
  if (!response.ok) {
    const errors: Record<number, string> = {
      402: "The public API requires Inalia Pro.",
      403: /\/(audience-questions|feedback-messages)$/.test(path)
        ? "Log out and run Log in to Inalia with audience access enabled."
        : "Check your account and write permissions. Highlighting is unavailable in demo mode.",
      404: "This item is no longer available. Refresh the list.",
      429: "Too many requests. Wait a minute before refreshing.",
    };
    if (response.status === 422) {
      const details = z
        .object({ error: z.object({ fields: z.record(z.string(), z.array(z.string())) }) })
        .safeParse(await response.json().catch(() => null));
      if (details.success) throw new Error(Object.values(details.data.error.fields).flat().join("\n"));
    }
    throw new Error(errors[response.status] ?? `Inalia API returned HTTP ${response.status}`);
  }
  return response.json();
}

const meta = z.object({ next_cursor: z.string().min(1).nullable() });
async function pages<T>(path: string, schema: z.ZodType<T>) {
  const items: T[] = [];
  const seen = new Set<string>();
  let cursor: string | null = null;
  do {
    const result = await request(cursor ? `${path}?${new URLSearchParams({ cursor })}` : path);
    items.push(...z.array(schema).parse(result.data));
    cursor = meta.parse(result.meta).next_cursor;
    if (cursor && seen.has(cursor)) throw new Error("Inalia returned a repeated page. Refresh the list.");
    if (cursor) seen.add(cursor);
  } while (cursor);
  return items;
}

const talkPath = (value: string) => `talks/${id.parse(value)}`;
const questionPath = (value: string) => `questions/${id.parse(value)}`;
const presenter = z.object({ username: z.string() });
export const account = async () => presenter.parse((await request("me")).data);

// A logout preview must never refresh or invalidate credentials before confirmation.
export async function logoutUsername(token: string) {
  const response = await send(token, "me", "GET", undefined, 2000);
  if (response.ok) return presenter.parse((await response.json()).data).username;
}
export const talks = () => pages("talks", talk);
export const getTalk = async (id: string) => talk.parse((await request(talkPath(id))).data);
export const questions = (id: string) => pages(`${talkPath(id)}/questions`, question);
export const answers = (id: string) => pages(`${questionPath(id)}/results`, answer);
export const inbox = (id: string) => pages(`${talkPath(id)}/audience-questions`, audience);
export const messages = (id: string) => pages(`${talkPath(id)}/feedback-messages`, feedback);
export const slidev = async (id: string) =>
  z.string().parse((await request(`${questionPath(id)}/slidev`)).data.component);

const stats = z.object({
  audience_questions_count: z.number(),
  feedback_messages_count: z.number(),
  feedback_reactions: z.array(reaction),
});
export async function engagement(id: string) {
  const data = stats.parse((await request(`${talkPath(id)}/engagement`)).data);
  return {
    questions: data.audience_questions_count,
    messages: data.feedback_messages_count,
    reactions: data.feedback_reactions.reduce((n, r) => n + r.count, 0),
    breakdown: data.feedback_reactions,
  };
}
export const reactions = async (id: string) => (await engagement(id)).breakdown;

export type PresentationChange =
  | "run"
  | "finish"
  | Partial<
      Pick<Talk, "demo_mode" | "feedback_enabled" | "audience_questions_enabled" | "live_reactions_enabled">
    >
  | { highlighted_question_id: string | null };
export async function control(t: Talk, change: PresentationChange) {
  const path = talkPath(t.id);
  if (typeof change === "string") await request(`${path}/${change}`, "POST");
  else await request(`${path}/presentation`, "PATCH", change);
}

type TalkInput = Pick<Talk, "title" | "description" | "event_name" | "event_location" | "deck_url"> & {
  date: Date;
};
export async function saveTalk({ date, ...fields }: TalkInput, key: string, original?: Talk) {
  const scheduled_at = date.toISOString();
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  if (!original) {
    const result = await request("talks", "POST", {
      ...fields,
      description: fields.description || fields.title,
      scheduled_at,
      timezone,
      color: "#a855f7",
      idempotency_key: key,
    });
    return talk.parse(result.data);
  }
  const changes = Object.fromEntries(
    Object.entries(fields).filter(([field, value]) => {
      const previous = original[field as keyof Talk];
      return (previous ?? "") !== (value ?? "");
    }),
  );
  if (date.getTime() !== Date.parse(original.instant)) Object.assign(changes, { scheduled_at, timezone });
  return talk.parse((await request(talkPath(original.id), "PATCH", changes)).data);
}

export async function renamePoll(id: string, prompt: string) {
  const result = await request(questionPath(id), "PATCH", { question: prompt.trim() });
  return question.parse(result.data);
}

export async function createPoll(talkId: string, prompt: string, kind: string, options: string) {
  const input = pollInput(prompt, kind, options);
  const { type, choices } = input;
  const multiple = type === "multiple_select";
  const colors = ["#a855f7", "#16a34a", "#2563eb", "#ea580c", "#db2777", "#0891b2"];
  const result = await request(`${talkPath(talkId)}/questions`, "POST", {
    question: input.question,
    type,
    options: {
      label: "Your answer",
      placeholder: choices ? "Choose an answer" : "Enter your answer…",
      ...(choices && {
        selection_type: multiple ? "checkbox" : "radio",
        chart_type: "bar",
        choices: choices.map((text, i) => ({ text, value: text, color: colors[i % colors.length] })),
        ...(multiple && { min_selections: 1, max_selections: choices.length }),
      }),
    },
  });
  return question.parse(result.data);
}
