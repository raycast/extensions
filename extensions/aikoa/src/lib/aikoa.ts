import { getPreferenceValues, openExtensionPreferences, PopToRootType, showHUD, showToast, Toast } from "@raycast/api";

// Both commands take the same title and note, so one generated type serves them.
export type TaskArguments = Arguments.AddTask;

type ErrorBody = {
  error?: string;
  message?: string;
  errors?: Record<string, string[]>;
};

const DEFAULT_URL = "https://aikoa.app";

function apiUrl(baseUrl: string | undefined, path: string): string {
  const base = (baseUrl?.trim() || DEFAULT_URL).replace(/\/+$/, "");
  return `${base}/api/v1/${path}`;
}

async function describeFailure(response: Response): Promise<{ title: string; message?: string; fixInPrefs: boolean }> {
  let body: ErrorBody = {};
  try {
    body = (await response.json()) as ErrorBody;
  } catch {
    // Non-JSON body (proxy error page etc.); fall back to the status code.
  }

  switch (response.status) {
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
        title: `Aikoa returned ${response.status}`,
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
  const title = args.title.trim();
  const note = args.note?.trim();

  if (!title) {
    await showToast({ style: Toast.Style.Failure, title: "Type a task first" });
    return;
  }

  const toast = await showToast({ style: Toast.Style.Animated, title: "Adding to Aikoa…" });

  let response: Response;
  try {
    response = await fetch(apiUrl(baseUrl, request.path), {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiToken.trim()}`,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({ title, ...(note ? { note } : {}), ...request.extra }),
    });
  } catch (error) {
    toast.style = Toast.Style.Failure;
    toast.title = "Couldn't reach Aikoa";
    toast.message = error instanceof Error ? error.message : String(error);
    return;
  }

  if (!response.ok) {
    const failure = await describeFailure(response);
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
  const created = (await response.json().catch(() => null)) as {
    data?: { week_number?: number | null; date?: string | null };
  } | null;
  if (created === null) {
    toast.style = Toast.Style.Failure;
    toast.title = "Unexpected answer from Aikoa";
    toast.message = "Check the Aikoa URL in the extension preferences";
    toast.primaryAction = { title: "Open Preferences", onAction: () => openExtensionPreferences() };
    return;
  }

  // A server older than the `date` field ignores it and files the task in Anytime; say so rather than claim today.
  if (request.expectDay && created.data) {
    if (created.data.week_number === null) {
      toast.style = Toast.Style.Failure;
      toast.title = "Added to Anytime, not today";
      toast.message = "This Aikoa server can't put a task on a day yet. Move it in the planner.";
      return;
    }
    // Aikoa may pick another day (a hidden weekend goes to Monday): name the day it chose.
    where = dayName(created.data.date) ?? where;
  }

  await toast.hide();
  // Cleared only after a success: on a failure the typed task stays for another try.
  await showHUD(`Added to ${where}: ${title}`, { clearRootSearch: true, popToRootType: PopToRootType.Immediate });
}
