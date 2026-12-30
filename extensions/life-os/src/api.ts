import { getPreferenceValues } from "@raycast/api";
import type { Busy, LevelTime } from "./availability";
import type { EpiphanyKind } from "./epiphany-kinds";

// The Life OS quick-add address. `forceFunctionRegion` runs it beside the database, so adding
// something is one short trip. The key can only add; the one thing it reads is which
// times to offer: work hours, levels of availability, and when the calendar is busy, never what is on it.
const ENDPOINT =
  "https://uisrijxdvpjrrcyzsvil.supabase.co/functions/v1/lifeos-quick-add?forceFunctionRegion=eu-central-2";
const TIMEOUT_MS = 15_000;

export type { QuickAdd };
export type Cadence = "daily" | "weekly" | "monthly" | "quarterly" | "yearly";
export type Zone = "comfort" | "growth" | "future";
export type World = "professional" | "personal";
export type When = "this_quarter" | "next_quarter" | "this_year" | "next_year" | "three_years";
export const CADENCE_WORDS: Record<Cadence, string> = {
  daily: "Daily",
  weekly: "Weekly",
  monthly: "Monthly",
  quarterly: "Quarterly",
  yearly: "Yearly",
};

type QuickAdd =
  | { action: "morning_page"; text: string; date: string }
  | { action: "epiphany"; text: string; date: string; lifeArea?: string; kind?: EpiphanyKind }
  | { action: "big_rock"; title: string; world: World; when: When; date: string; lifeArea?: string; notes?: string }
  | { action: "sop"; kind: "time"; title: string; cadence: Cadence; notes?: string }
  | { action: "sop"; kind: "trigger"; trigger: string; title?: string; area?: string; notes?: string }
  | {
      action: "calendar_event";
      title: string;
      start: string;
      allDay: boolean;
      minutes: number;
      timeZone: string;
      notes?: string;
    }
  | { action: "habit"; name: string; zone: Zone; date: string; lifeArea?: string; notes?: string }
  | { action: "person"; name: string; cadence: string; lifeArea?: string; tags?: string[]; notes?: string };

/** A refusal Life OS explained, or a connection that failed. `keyProblem` means the key needs replacing. */
export class QuickAddError extends Error {
  constructor(
    message: string,
    readonly keyProblem = false,
  ) {
    super(message);
  }
}

async function ask<T>(body: Record<string, unknown>): Promise<T> {
  const key = getPreferenceValues<Preferences>().lifeOsKey.trim();
  let response: Response;
  try {
    response = await fetch(ENDPOINT, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    // Never retried automatically: a request that timed out may still have been saved.
    throw new QuickAddError("Couldn't reach Life OS. Check your connection and try again.");
  }
  const answer = (await response.json().catch(() => null)) as ({ ok?: boolean; error?: string } & T) | null;
  if (!response.ok || !answer?.ok) {
    throw new QuickAddError(
      answer?.error ?? "Life OS couldn't add that just now. Try again in a moment.",
      response.status === 401,
    );
  }
  return answer;
}

export const quickAdd = (body: QuickAdd) => ask<{ url?: string }>(body);

/** When the person's Google Calendar is busy over the next two weeks, their work hours, and any levels they set. Times only. */
export const readAvailability = () =>
  ask<{ busy: Busy[]; workday: { start: string; end: string }; levels?: LevelTime[] }>({ action: "availability" });

/** yyyy-mm-dd where the person is, so "today" is their today. */
export function localDay(date = new Date()) {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}
