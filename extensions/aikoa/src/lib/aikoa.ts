import { getPreferenceValues, openExtensionPreferences, PopToRootType, showHUD, showToast, Toast } from "@raycast/api";
import { formatDuration, parseTitle, TitleParts } from "./shorthand";

// Both commands take the same title and note, so one generated type serves them.
export type TaskArguments = Arguments.AddTask;

type ErrorBody = {
  error?: string;
  message?: string;
  errors?: Record<string, string[]>;
  required_feature?: string;
};

type CreatedTask = {
  week_number?: number | null;
  date?: string | null;
  client?: string | null;
  spent_minutes?: number | null;
  reminder_time?: string | null;
};

const DEFAULT_URL = "https://aikoa.app";

function apiUrl(baseUrl: string | undefined, path: string): string {
  const base = (baseUrl?.trim() || DEFAULT_URL).replace(/\/+$/, "");
  return `${base}/api/v1/${path}`;
}

function describeFailure(status: number, body: ErrorBody): { title: string; message?: string; fixInPrefs: boolean } {
  switch (status) {
    case 401:
      return { title: "Invalid API token", message: "Check the token in the extension preferences", fixInPrefs: true };
    case 403:
      return {
        title: "API access not available",
        message: body.message ?? body.error ?? "Your Aikoa plan doesn't include API access",
        fixInPrefs: false,
      };
    case 422: {
      const first = body.errors ? Object.values(body.errors)[0]?.[0] : undefined;
      return { title: "Task not accepted", message: first ?? body.error, fixInPrefs: false };
    }
    default:
      return {
        title: `Aikoa returned ${status}`,
        message: body.message ?? body.error,
        fixInPrefs: false,
      };
  }
}

/** "today" for today's date, else the weekday ("Monday"); null when Aikoa sent no date. */
function dayName(date: string | null | undefined): string | null {
  if (!date) return null;
  const now = new Date();
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  if (date === today) return "today";
  return new Date(`${date}T12:00:00`).toLocaleDateString("en-US", { weekday: "long" });
}

/**
 * Send one task to Aikoa and say how it went: a HUD on success, a toast that
 * names the problem on failure. `where` is the place the HUD reports, e.g. "Anytime".
 */
export async function addTask(
  args: TaskArguments,
  request: { path: string; extra?: Record<string, string>; expectDay?: boolean },
  where: string,
): Promise<void> {
  const { apiToken, baseUrl } = getPreferenceValues<Preferences>();
  const typed = args.title.trim();
  const note = args.note?.trim();

  if (!typed) {
    await showToast({ style: Toast.Style.Failure, title: "Type a task first" });
    return;
  }

  const toast = await showToast({ style: Toast.Style.Animated, title: "Adding to Aikoa…" });

  // Anytime has no day for a reminder to go off on.
  const read = { client: true, time: true, reminder: request.expectDay === true };
  let sent: TitleParts;
  let reminderRefusal: string | undefined;
  let response: Response;

  // A refusal saves nothing, so it is safe to send again. Each pass turns off at least one kind of shorthand: four at most.
  for (;;) {
    sent = parseTitle(typed, read);
    try {
      response = await fetch(apiUrl(baseUrl, request.path), {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiToken.trim()}`,
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({ ...sent, ...(note ? { note } : {}), ...request.extra }),
      });
    } catch (error) {
      toast.style = Toast.Style.Failure;
      toast.title = "Couldn't reach Aikoa";
      toast.message = error instanceof Error ? error.message : String(error);
      return;
    }

    if (response.ok) break;

    // A non-JSON body (proxy error page etc.) leaves the status code to go by.
    const body = ((await response.json().catch(() => null)) ?? {}) as ErrorBody;

    const switchedOff = response.status === 403 ? body.required_feature : undefined;
    const invalid = response.status === 422 ? body.errors : undefined;

    // With the feature switched off in Aikoa, "#acme" and "at 16:00" are just words in the title, as in the app.
    // So is a value Aikoa cannot store, such as "~2000" in "Order ~2000 stickers".
    const refusedClient = read.client && (switchedOff === "time_estimate_per_task" || invalid?.client);
    const refusedTime = read.time && (switchedOff === "time_estimate_per_task" || invalid?.spent_minutes);
    if (refusedClient || refusedTime) {
      if (refusedClient) read.client = false;
      if (refusedTime) read.time = false;
      continue;
    }
    if (read.reminder && switchedOff === "task_reminder") {
      read.reminder = false;
      continue;
    }
    if (read.reminder && invalid?.reminder_time) {
      read.reminder = false;
      reminderRefusal = invalid.reminder_time[0];
      continue;
    }

    const failure = describeFailure(response.status, body);
    toast.style = Toast.Style.Failure;
    toast.title = failure.title;
    toast.message = failure.message;
    if (failure.fixInPrefs) {
      toast.primaryAction = { title: "Open Preferences", onAction: () => openExtensionPreferences() };
    }
    return;
  }

  // Aikoa's API always answers in JSON. Anything else (a login page or proxy at a custom URL) did not reach it.
  // A JSON answer may already have saved the task, so it is never reported as a failure: a retry would add it twice.
  const created = (await response.json().catch(() => null)) as { data?: CreatedTask } | null;
  if (created === null) {
    toast.style = Toast.Style.Failure;
    toast.title = "Unexpected answer from Aikoa";
    toast.message = "Check the Aikoa URL in the extension preferences";
    toast.primaryAction = { title: "Open Preferences", onAction: () => openExtensionPreferences() };
    return;
  }

  // Named from the answer, not from what was sent: this is what Aikoa saved. A server older than a field ignores it,
  // and the text has left the title by then, so name what was lost.
  const saved = created.data;
  const lost = [
    reminderRefusal
      ? `no reminder: ${reminderRefusal.charAt(0).toLowerCase()}${reminderRefusal.slice(1).replace(/\.$/, "")}`
      : null,
    saved && sent.client && !saved.client ? `client ${sent.client} not set` : null,
    saved && sent.spent_minutes && !saved.spent_minutes ? `time ${formatDuration(sent.spent_minutes)} not set` : null,
    saved && sent.reminder_time && !saved.reminder_time ? `reminder ${sent.reminder_time} not set` : null,
  ].filter(Boolean);

  // A server older than the `date` field ignores it and files the task in Anytime; say so rather than claim today.
  if (request.expectDay && saved) {
    if (saved.week_number === null) {
      toast.style = Toast.Style.Failure;
      toast.title = "Added to Anytime, not today";
      toast.message = ["This Aikoa server can't put a task on a day yet. Move it in the planner.", ...lost].join(" · ");
      return;
    }
    // Aikoa may pick another day (a hidden weekend goes to Monday): name the day it chose.
    where = dayName(saved.date) ?? where;
  }

  const details = [
    sent.title,
    saved?.client,
    saved?.spent_minutes ? formatDuration(saved.spent_minutes) : null,
    saved?.reminder_time,
    ...lost,
  ].filter(Boolean);

  await toast.hide();
  // Cleared only after a success: on a failure the typed task stays for another try.
  await showHUD(`Added to ${where}: ${details.join(" · ")}`, {
    clearRootSearch: true,
    popToRootType: PopToRootType.Immediate,
  });
}
