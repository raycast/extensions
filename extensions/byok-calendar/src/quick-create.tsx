import { getPreferenceValues, LaunchProps, openExtensionPreferences, showHUD, showToast, Toast } from "@raycast/api";
import { formatEventSummary, parseDateInput, resolveCalendarSelection } from "./date-utils";
import { getSavedDefaultCalendar } from "./default-calendar";
import { createCalendarEvent, listCalendars } from "./eventkit";
import { getEffectiveModel, parseNaturalLanguageEvent } from "./llm";

export default async function Command(props: LaunchProps<{ arguments: Arguments.QuickCreate }>) {
  const input = props.arguments.input?.trim();
  if (!input) {
    await showToast({
      style: Toast.Style.Failure,
      title: "Enter an event description",
    });
    return;
  }

  const prefs = getPreferenceValues<Preferences>();
  const provider = prefs.provider ?? "openai";
  const toast = await showToast({
    style: Toast.Style.Animated,
    title: "Creating calendar event…",
    message: `${provider} · ${getEffectiveModel(prefs)}`,
  });

  let created;
  try {
    const [calendars, savedDefault] = await Promise.all([listCalendars(), getSavedDefaultCalendar()]);
    const parsed = await parseNaturalLanguageEvent(input, prefs, calendars);
    const selection = resolveCalendarSelection(
      calendars,
      parsed.suggestedCalendar,
      savedDefault.calendarLabel,
      savedDefault.calendarId,
    );

    if (selection.ambiguousMatches && selection.ambiguousMatches.length > 0) {
      const names = selection.ambiguousMatches.map((c) => `${c.title} (${c.source})`).join(", ");
      throw new Error(
        `Calendar "${selection.query}" is ambiguous (${names}). Run "Set Default Calendar" or use Create Calendar Event.`,
      );
    }

    if (!selection.calendarId) {
      throw new Error("No writable calendar available.");
    }

    created = await createCalendarEvent({
      calendarId: selection.calendarId,
      title: parsed.title,
      startDate: parsed.startDate,
      endDate: parsed.endDate,
      isAllDay: parsed.isAllDay,
      location: parsed.location || undefined,
      notes: parsed.notes || undefined,
      url: parsed.url || undefined,
      alertMinutes: parsed.alertMinutes !== null ? [parsed.alertMinutes] : [],
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    toast.style = Toast.Style.Failure;
    toast.title = "Failed to create event";
    toast.message = message;
    if (message.toLowerCase().includes("api key")) {
      toast.primaryAction = {
        title: "Open Preferences",
        onAction: () => openExtensionPreferences(),
      };
    }
    return;
  }

  try {
    const summary = formatEventSummary(
      parseDateInput(created.startDate, created.isAllDay),
      parseDateInput(created.endDate, created.isAllDay),
      created.isAllDay,
    );
    await toast.hide();
    await showHUD(`✓ ${created.title} · ${summary} (${created.calendarTitle})`);
  } catch {
    // Event already committed; ignore post-save HUD errors
  }
}
