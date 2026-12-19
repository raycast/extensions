import {
  Action,
  ActionPanel,
  Clipboard,
  closeMainWindow,
  Color,
  Detail,
  environment,
  Form,
  getPreferenceValues,
  getSelectedText,
  Icon,
  Keyboard,
  open,
  openExtensionPreferences,
  popToRoot,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { MutableRefObject, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  formatEventSummary,
  formatLocalDateOnly,
  formatLocalISO,
  parseDateInput,
  resolveCalendarSelection,
  shiftEventRangeByDays,
  snapEventRangeToDateKey,
} from "../date-utils";
import { getSavedDefaultCalendar, saveDefaultCalendar } from "../default-calendar";
import { createCalendarEvent, EventKitError, listCalendarEvents, listCalendars } from "../eventkit";
import { getEffectiveModel, parseNaturalLanguageEvent } from "../llm";
import {
  advanceTransitionTick,
  applyReturnedDaySnapshot,
  clearActiveTransitionOnly,
  computeCanOpenDayView,
  createTransitionControllerState,
  diffDaysLocal,
  getTransitionFrameMs,
  planVizTransition,
  resetTransitionController,
  shouldStartInMonthView,
  TransitionControllerState,
  VizViewSnapshot,
} from "../transitions";
import { CalendarInfo, CreatedEventResult, ExistingCalendarEvent, ParsedEvent, ScheduleFetchResult } from "../types";
import { DefaultCalendarPicker } from "./DefaultCalendarPicker";
import {
  computeContextWindow,
  computeFocusWindow,
  computeStableTimeAxis,
  detectConflicts,
  getDraftOccupiedEndDay,
  getExistingEventKey,
  renderEventVisualization,
  renderParsingVisualization,
  renderSavedConfirmationVisualization,
  ScheduleStatus,
  TimeAxisWindow,
} from "../viz";

interface EventDraft {
  promptText: string;
  title: string;
  calendarId: string;
  isAllDay: boolean;
  startDate: Date;
  endDate: Date;
  location: string;
  alertValue: string;
  url: string;
  notes: string;
  sourceTimezone: string | null;
  sourceTimeSummary: string | null;
  alternateDates: string[];
}

interface WorkflowSaveLock {
  inFlight: boolean;
  committed: boolean;
}

interface SavedConfirmationState {
  created: CreatedEventResult;
  draft: EventDraft;
  calendarColor?: string;
}

interface ScheduleSnapshot {
  result: ScheduleFetchResult;
  requestWindowStartMs: number;
  requestWindowEndMs: number;
  focusStartMs: number;
  focusEndMs: number;
  fetchedAt: number;
}

const STANDARD_ALERTS: Array<{ value: string; title: string }> = [
  { value: "none", title: "None" },
  { value: "0", title: "At time of event" },
  { value: "5", title: "5 minutes before" },
  { value: "10", title: "10 minutes before" },
  { value: "15", title: "15 minutes before" },
  { value: "30", title: "30 minutes before" },
  { value: "60", title: "1 hour before" },
  { value: "120", title: "2 hours before" },
  { value: "1440", title: "1 day before" },
];

const QUICK_DURATIONS: Array<{ minutes: number; label: string }> = [
  { minutes: 15, label: "15 minutes" },
  { minutes: 30, label: "30 minutes" },
  { minutes: 45, label: "45 minutes" },
  { minutes: 60, label: "1 hour" },
  { minutes: 90, label: "1.5 hours" },
  { minutes: 120, label: "2 hours" },
  { minutes: 180, label: "3 hours" },
];

function formatCustomAlertLabel(minutes: number): string {
  if (minutes === 0) return "At time of event";
  if (minutes % 1440 === 0) {
    const days = minutes / 1440;
    return `${days} ${days === 1 ? "day" : "days"} before`;
  }
  if (minutes % 60 === 0) {
    const hours = minutes / 60;
    return `${hours} ${hours === 1 ? "hour" : "hours"} before`;
  }
  return `${minutes} minutes before`;
}

function formatAlertDisplay(alertValue: string): string {
  if (alertValue === "none") return "None";
  const match = STANDARD_ALERTS.find((a) => a.value === alertValue);
  if (match) return match.title;
  const mins = Number(alertValue);
  return Number.isFinite(mins) && mins >= 0 ? formatCustomAlertLabel(mins) : "None";
}

function buildAlertOptions(alertValue: string): Array<{ value: string; title: string }> {
  if (alertValue === "none" || STANDARD_ALERTS.some((a) => a.value === alertValue)) {
    return STANDARD_ALERTS;
  }
  const mins = Number(alertValue);
  if (!Number.isFinite(mins) || mins < 0) return STANDARD_ALERTS;
  return [...STANDARD_ALERTS, { value: String(mins), title: formatCustomAlertLabel(mins) }];
}

function formatTimeShort(d: Date): string {
  return new Intl.DateTimeFormat("en-US", {
    hour: "numeric",
    minute: "2-digit",
  }).format(d);
}

function isSafeHttpUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

function formatParseReadyToastMessage(draft: EventDraft, forceDayView = false): string {
  const now = new Date();
  const opensDay = computeCanOpenDayView(draft, forceDayView, shouldStartInMonthView(draft, forceDayView, now), now);
  return opensDay ? "↵ Day View · ⌥Arrows Adjust · ⌘E Edit" : "↵ Save · ⌥Arrows Adjust · ⌘E Edit";
}

function snapshotCoversFocus(snapshot: ScheduleSnapshot, focusStartMs: number, focusEndMs: number): boolean {
  if (snapshot.focusStartMs <= focusStartMs && snapshot.focusEndMs >= focusEndMs) {
    return true;
  }
  if (!snapshot.result.truncated && !snapshot.result.windowClamped) {
    const winStartMs = Date.parse(snapshot.result.windowStart);
    const effEndMs = Date.parse(snapshot.result.effectiveWindowEnd);
    if (Number.isFinite(winStartMs) && Number.isFinite(effEndMs)) {
      return winStartMs <= focusStartMs && effEndMs >= focusEndMs;
    }
  }
  return false;
}

function snapshotCoversDisplayWindow(
  snapshot: ScheduleSnapshot,
  windowStartMs: number,
  windowEndMs: number,
  focusStartMs: number,
  focusEndMs: number,
): boolean {
  return (
    snapshot.requestWindowStartMs <= windowStartMs &&
    snapshot.requestWindowEndMs >= windowEndMs &&
    snapshotCoversFocus(snapshot, focusStartMs, focusEndMs)
  );
}

function toggleAllDayDraft(draft: EventDraft, nextAllDay: boolean, defaultDurationMinutes?: string): EventDraft {
  if (nextAllDay === draft.isAllDay) return draft;
  if (nextAllDay) {
    // Half-open [start, end): a timed event ending at exact 00:00:00.000 does NOT occupy the next day (P2 #19).
    const occEndDay = getDraftOccupiedEndDay(draft.startDate, draft.endDate, false);
    const sDay = parseDateInput(formatLocalDateOnly(draft.startDate), true);
    const eDay = parseDateInput(formatLocalDateOnly(occEndDay), true);
    return {
      ...draft,
      isAllDay: true,
      startDate: sDay,
      endDate: eDay < sDay ? sDay : eDay,
      sourceTimezone: null,
      sourceTimeSummary: null,
    };
  }
  const defaultDur = Math.max(15, Number.parseInt(defaultDurationMinutes || "60", 10) || 60);
  const spanDays = Math.max(1, diffDaysLocal(draft.startDate, draft.endDate) + 1);
  const timedStart = new Date(
    draft.startDate.getFullYear(),
    draft.startDate.getMonth(),
    draft.startDate.getDate(),
    9,
    0,
    0,
    0,
  );
  // Preserve multi-day spans when converting All-Day -> Timed (P2 #19).
  let timedEnd: Date;
  if (spanDays > 1) {
    const endCandidate = new Date(
      draft.endDate.getFullYear(),
      draft.endDate.getMonth(),
      draft.endDate.getDate(),
      17,
      0,
      0,
      0,
    );
    timedEnd =
      endCandidate.getTime() > timedStart.getTime()
        ? endCandidate
        : new Date(timedStart.getTime() + defaultDur * 60_000);
  } else {
    timedEnd = new Date(timedStart.getTime() + defaultDur * 60_000);
  }
  return {
    ...draft,
    isAllDay: false,
    startDate: timedStart,
    endDate: timedEnd,
    sourceTimezone: null,
    sourceTimeSummary: null,
  };
}

async function buildDraftFromParsed(
  parsed: ParsedEvent,
  promptText: string,
  availableCalendars: CalendarInfo[],
): Promise<EventDraft> {
  const parsedStart = parseDateInput(parsed.startDate, parsed.isAllDay);
  const parsedEnd = parseDateInput(parsed.endDate, parsed.isAllDay);
  const savedDefault = await getSavedDefaultCalendar();
  const selection = resolveCalendarSelection(
    availableCalendars,
    parsed.suggestedCalendar,
    savedDefault.calendarLabel,
    savedDefault.calendarId,
  );
  let calendarId = "";
  if (selection.calendarId) {
    calendarId = selection.calendarId;
  } else if (selection.ambiguousMatches && selection.ambiguousMatches.length > 0) {
    const names = selection.ambiguousMatches.map((c) => `${c.title} (${c.source})`).join(", ");
    await showToast({
      style: Toast.Style.Animated,
      title: `Multiple calendars named "${selection.query}"`,
      message: `Press ⌘L to pick one: ${names}`,
    });
  }

  return {
    promptText,
    title: parsed.title,
    calendarId,
    isAllDay: parsed.isAllDay,
    startDate: parsedStart,
    endDate: parsedEnd,
    location: parsed.location,
    alertValue: parsed.alertMinutes !== null ? String(parsed.alertMinutes) : "none",
    url: parsed.url,
    notes: parsed.notes,
    sourceTimezone: parsed.sourceTimezone ?? null,
    sourceTimeSummary: parsed.sourceTimeSummary ?? null,
    alternateDates: parsed.alternateDates ?? [],
  };
}

async function saveEventDraft(
  draft: EventDraft,
  calendars: CalendarInfo[],
  calendarsLoaded: boolean,
  calendarError: string | null,
  saveLock: WorkflowSaveLock,
  onCalendarNotFound: () => void,
): Promise<CreatedEventResult | null> {
  const trimmedTitle = draft.title.trim();
  if (!trimmedTitle) {
    await showToast({
      style: Toast.Style.Failure,
      title: "Title is required",
    });
    return null;
  }

  if (calendars.length === 0) {
    if (calendarsLoaded && !calendarError) {
      await showToast({
        style: Toast.Style.Failure,
        title: "No writable calendar available",
        message: "Enable a writable calendar in macOS Calendar, then press ⌘⇧C to refresh.",
      });
    } else {
      await showToast({
        style: Toast.Style.Failure,
        title: "Calendar access unavailable",
        message: calendarError ?? "Press ⌘⇧C to retry loading calendars.",
      });
    }
    return null;
  }

  if (!draft.calendarId) {
    await showToast({
      style: Toast.Style.Failure,
      title: "Select a calendar first",
      message: "Press ⌘L to pick a calendar or ⌘E to edit details.",
    });
    return null;
  }

  const safeStart = draft.startDate ?? new Date();
  const safeEnd = draft.endDate ?? new Date(safeStart.getTime() + 60 * 60_000);
  if (!draft.isAllDay && safeEnd.getTime() <= safeStart.getTime()) {
    await showToast({
      style: Toast.Style.Failure,
      title: "End time must be after start time",
    });
    return null;
  }
  if (draft.isAllDay && formatLocalDateOnly(safeEnd) < formatLocalDateOnly(safeStart)) {
    await showToast({
      style: Toast.Style.Failure,
      title: "End date cannot be before start date",
    });
    return null;
  }

  const toast = await showToast({
    style: Toast.Style.Animated,
    title: "Saving event…",
  });

  let created: CreatedEventResult;
  try {
    const alertMinutes =
      draft.alertValue !== "none" && Number.isFinite(Number(draft.alertValue)) ? [Number(draft.alertValue)] : [];

    created = await createCalendarEvent({
      calendarId: draft.calendarId,
      title: trimmedTitle,
      startDate: draft.isAllDay ? formatLocalDateOnly(safeStart) : formatLocalISO(safeStart),
      endDate: draft.isAllDay ? formatLocalDateOnly(safeEnd) : formatLocalISO(safeEnd),
      isAllDay: draft.isAllDay,
      location: draft.location.trim() || undefined,
      notes: draft.notes.trim() || undefined,
      url: draft.url.trim() || undefined,
      alertMinutes,
    });
    // Mark workflow-wide commit immediately after the native write succeeds (P1 #7).
    saveLock.committed = true;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    toast.style = Toast.Style.Failure;
    toast.title = "Failed to save event";
    toast.message = message;
    if (err instanceof EventKitError && err.code === "CALENDAR_NOT_FOUND") {
      onCalendarNotFound();
    }
    return null;
  }

  try {
    const summary = formatEventSummary(
      parseDateInput(created.startDate, created.isAllDay),
      parseDateInput(created.endDate, created.isAllDay),
      created.isAllDay,
    );
    toast.style = Toast.Style.Success;
    toast.title = `Added to ${created.calendarTitle}`;
    toast.message = `${created.title} · ${summary}`;
  } catch {
    // Ignore post-save toast formatting failures
  }
  return created;
}

// =========================================================================
// POST-SAVE CONFIRMATION VIEW
// =========================================================================
const SAVED_ANIM_STEPS = 8;
const SAVED_ANIM_FRAME_MS = 60;

interface SavedEventConfirmationViewProps {
  confirmation: SavedConfirmationState;
  isRoot: boolean;
  onAddAnother: () => void;
}

function SavedEventConfirmationView({ confirmation, isRoot, onAddAnother }: SavedEventConfirmationViewProps) {
  const [animStep, setAnimStep] = useState<number>(0);

  useEffect(() => {
    setAnimStep(0);
    let step = 0;
    const id = setInterval(() => {
      step += 1;
      setAnimStep(step);
      if (step >= SAVED_ANIM_STEPS) {
        clearInterval(id);
      }
    }, SAVED_ANIM_FRAME_MS);
    return () => clearInterval(id);
  }, [confirmation.created.eventId]);

  const { created, draft, calendarColor } = confirmation;
  const startDate = useMemo(
    () => parseDateInput(created.startDate, created.isAllDay),
    [created.isAllDay, created.startDate],
  );
  const endDate = useMemo(() => parseDateInput(created.endDate, created.isAllDay), [created.endDate, created.isAllDay]);
  const summaryText = useMemo(
    () => formatEventSummary(startDate, endDate, created.isAllDay),
    [created.isAllDay, endDate, startDate],
  );
  const alertDisplay = formatAlertDisplay(draft.alertValue);
  const appearance = environment.appearance === "light" ? "light" : "dark";
  const progress = Math.min(1, (animStep + 0.5) / SAVED_ANIM_STEPS);

  const viz = useMemo(
    () =>
      renderSavedConfirmationVisualization({
        title: created.title,
        startDate,
        endDate,
        isAllDay: created.isAllDay,
        calendarTitle: created.calendarTitle,
        calendarSource: created.calendarSource,
        calendarColor,
        location: draft.location,
        alertLabel: alertDisplay,
        appearance,
        progress: animStep >= SAVED_ANIM_STEPS ? 1 : progress,
      }),
    [
      alertDisplay,
      animStep,
      appearance,
      calendarColor,
      created.calendarSource,
      created.calendarTitle,
      created.isAllDay,
      created.title,
      draft.location,
      endDate,
      progress,
      startDate,
    ],
  );

  const copySummary = [
    created.title,
    summaryText,
    `Calendar: ${created.calendarTitle} (${created.calendarSource})`,
    draft.location.trim() ? `Location: ${draft.location.trim()}` : null,
    draft.url.trim() ? `URL: ${draft.url.trim()}` : null,
    draft.notes.trim() ? `Notes: ${draft.notes.trim()}` : null,
  ]
    .filter(Boolean)
    .join("\n");

  const handleDone = async () => {
    try {
      await closeMainWindow({ clearRootSearch: true });
      await popToRoot({ clearSearchBar: true });
    } catch {
      // Ignore close cleanup failures
    }
  };

  const handleOpenCalendarApp = async () => {
    try {
      await open("/System/Applications/Calendar.app");
    } catch (err) {
      await showFailureToast(err, { title: "Could not open Apple Calendar" });
    }
  };

  return (
    <Detail
      navigationTitle={isRoot ? undefined : "Event Added"}
      markdown={`![Event added confirmation](${viz.dataUri})`}
      metadata={
        <Detail.Metadata>
          <Detail.Metadata.TagList title="Status">
            <Detail.Metadata.TagList.Item text="Added to Calendar" color={Color.Green} />
          </Detail.Metadata.TagList>
          <Detail.Metadata.Label title="When" text={summaryText} />
          <Detail.Metadata.TagList title="Calendar">
            <Detail.Metadata.TagList.Item
              text={`${created.calendarTitle} (${created.calendarSource})`}
              color={calendarColor || Color.Green}
            />
          </Detail.Metadata.TagList>
          {draft.location.trim().length > 0 && <Detail.Metadata.Label title="Location" text={draft.location.trim()} />}
          <Detail.Metadata.Label title="Alert" text={alertDisplay} />
          {isSafeHttpUrl(draft.url.trim()) && (
            <Detail.Metadata.Link title="Link" target={draft.url.trim()} text={draft.url.trim()} />
          )}
          {draft.notes.trim().length > 0 && (
            <Detail.Metadata.Label
              title="Notes"
              text={
                draft.notes.trim().length > 100 ? `${draft.notes.trim().slice(0, 99).trimEnd()}…` : draft.notes.trim()
              }
            />
          )}
        </Detail.Metadata>
      }
      actions={
        <ActionPanel>
          <ActionPanel.Section title="Complete">
            <Action title="Done" icon={Icon.CheckCircle} onAction={() => void handleDone()} />
            <Action
              title="Add Another Event"
              icon={Icon.PlusCircle}
              shortcut={Keyboard.Shortcut.Common.New}
              onAction={onAddAnother}
            />
            <Action
              title="Open Apple Calendar"
              icon={Icon.Calendar}
              shortcut={Keyboard.Shortcut.Common.Open}
              onAction={() => void handleOpenCalendarApp()}
            />
          </ActionPanel.Section>
          <ActionPanel.Section title="Details">
            <Action.CopyToClipboard
              title="Copy Event Summary"
              icon={Icon.Clipboard}
              shortcut={Keyboard.Shortcut.Common.Copy}
              content={copySummary}
            />
            {isSafeHttpUrl(draft.url.trim()) && (
              <Action.OpenInBrowser title="Open Event Link" icon={Icon.Globe} url={draft.url.trim()} />
            )}
            <Action
              title="Open Extension Preferences"
              icon={Icon.Gear}
              shortcut={{ modifiers: ["cmd", "shift"], key: "," }}
              onAction={openExtensionPreferences}
            />
          </ActionPanel.Section>
        </ActionPanel>
      }
    />
  );
}

// =========================================================================
// PUSHED SCREEN: REFINE NATURAL-LANGUAGE PROMPT
// =========================================================================
const PARSING_FRAME_MS = 100;

interface ParsingEventViewProps {
  promptText: string;
  modelLabel: string;
  mode: "parse" | "reparse" | "selection";
  isRoot: boolean;
  cancelTitle?: string;
  onCancel: () => void;
}

function ParsingEventView({
  promptText,
  modelLabel,
  mode,
  isRoot,
  cancelTitle = "Edit Prompt",
  onCancel,
}: ParsingEventViewProps) {
  const startedAtRef = useRef<number>(Date.now());
  const [elapsedMs, setElapsedMs] = useState<number>(0);

  useEffect(() => {
    startedAtRef.current = Date.now();
    setElapsedMs(0);
    const id = setInterval(() => {
      setElapsedMs(Date.now() - startedAtRef.current);
    }, PARSING_FRAME_MS);
    return () => clearInterval(id);
  }, [promptText, mode]);

  const appearance = environment.appearance === "light" ? "light" : "dark";
  const viz = useMemo(
    () =>
      renderParsingVisualization({
        prompt: promptText,
        modelLabel,
        appearance,
        elapsedMs,
        now: new Date(startedAtRef.current),
        mode,
      }),
    [appearance, elapsedMs, mode, modelLabel, promptText],
  );

  const cleanedPrompt = promptText.replace(/\s+/g, " ").trim();

  return (
    <Detail
      isLoading={true}
      navigationTitle={isRoot ? undefined : mode === "reparse" ? "Reparsing Event" : "Parsing Event"}
      markdown={`![Parsing calendar preview](${viz.dataUri})`}
      metadata={
        <Detail.Metadata>
          <Detail.Metadata.Label
            title="Prompt"
            text={cleanedPrompt || (mode === "selection" ? "Reading selected text…" : "Preparing prompt…")}
          />
          <Detail.Metadata.TagList title="Status">
            <Detail.Metadata.TagList.Item
              text={viz.stageLabel}
              color={mode === "reparse" ? Color.Purple : Color.Blue}
            />
          </Detail.Metadata.TagList>
          <Detail.Metadata.Label title="Model" text={modelLabel} />
        </Detail.Metadata>
      }
      actions={
        <ActionPanel>
          <Action
            title={cancelTitle}
            icon={Icon.Pencil}
            shortcut={{ modifiers: ["cmd"], key: "r" }}
            onAction={onCancel}
          />
          <Action
            title="Open Extension Preferences"
            icon={Icon.Gear}
            shortcut={{ modifiers: ["cmd", "shift"], key: "," }}
            onAction={openExtensionPreferences}
          />
        </ActionPanel>
      }
    />
  );
}

interface RefinePromptFormProps {
  initialPrompt: string;
  calendars: CalendarInfo[];
  calendarError: string | null;
  prefs: Preferences;
  modelLabel: string;
  onParsed: (draft: EventDraft) => void;
  onCalendarsReloaded: (calendars: CalendarInfo[], error: string | null, loaded: boolean) => void;
}

function RefinePromptForm({
  initialPrompt,
  calendars: initialCalendars,
  calendarError: initialCalendarError,
  prefs,
  modelLabel,
  onParsed,
  onCalendarsReloaded,
}: RefinePromptFormProps) {
  const { pop } = useNavigation();
  const [promptText, setPromptText] = useState<string>(initialPrompt);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [calendars, setCalendars] = useState<CalendarInfo[]>(initialCalendars);
  const [calendarError, setCalendarError] = useState<string | null>(initialCalendarError);
  const activeAbortRef = useRef<AbortController | null>(null);
  const activeToastRef = useRef<Toast | null>(null);
  const parseRequestIdRef = useRef<number>(0);

  useEffect(() => {
    return () => {
      parseRequestIdRef.current += 1;
      activeAbortRef.current?.abort();
      void activeToastRef.current?.hide();
    };
  }, []);

  const handleReloadCalendars = useCallback(async () => {
    try {
      const loaded = await listCalendars();
      setCalendars(loaded);
      setCalendarError(null);
      onCalendarsReloaded(loaded, null, true);
      await showToast({
        style: Toast.Style.Success,
        title: `Loaded ${loaded.length} ${loaded.length === 1 ? "calendar" : "calendars"}`,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const isTimeout = err instanceof EventKitError && err.code === "PERMISSION_TIMEOUT";
      setCalendarError(msg);
      onCalendarsReloaded(calendars, msg, true);
      await showFailureToast(err, {
        title: isTimeout ? "Calendar permission timed out" : "Calendar access needed",
      });
    }
  }, [calendars, onCalendarsReloaded]);

  const runParse = useCallback(
    async (textToParse: string) => {
      const cleaned = textToParse.trim();
      if (!cleaned) {
        await showToast({
          style: Toast.Style.Failure,
          title: "Enter an event description first",
        });
        return;
      }

      activeAbortRef.current?.abort();
      const controller = new AbortController();
      activeAbortRef.current = controller;
      const reqId = ++parseRequestIdRef.current;

      setPromptText(cleaned);
      setIsLoading(true);
      const toast = await showToast({
        style: Toast.Style.Animated,
        title: "Parsing event…",
        message: modelLabel,
      });
      activeToastRef.current = toast;

      try {
        const parsed = await parseNaturalLanguageEvent(cleaned, prefs, calendars, new Date(), controller.signal);
        if (reqId !== parseRequestIdRef.current || controller.signal.aborted) {
          return;
        }
        const nextDraft = await buildDraftFromParsed(parsed, cleaned, calendars);
        // Re-check cancellation after async default-calendar lookup before applying state or navigating (P2 #17).
        if (reqId !== parseRequestIdRef.current || controller.signal.aborted) {
          return;
        }
        toast.style = Toast.Style.Success;
        toast.title = "Ready to confirm";
        toast.message = formatParseReadyToastMessage(nextDraft);
        activeToastRef.current = null;
        onParsed(nextDraft);
        pop();
      } catch (err) {
        if (reqId !== parseRequestIdRef.current || controller.signal.aborted) {
          return;
        }
        const message = err instanceof Error ? err.message : String(err);
        toast.style = Toast.Style.Failure;
        toast.title = "Failed to parse event";
        toast.message = message;
        activeToastRef.current = null;
        if (message.toLowerCase().includes("api key")) {
          toast.primaryAction = {
            title: "Open Preferences",
            onAction: () => openExtensionPreferences(),
          };
        }
      } finally {
        if (reqId === parseRequestIdRef.current) {
          setIsLoading(false);
        }
      }
    },
    [calendars, modelLabel, onParsed, pop, prefs],
  );

  const handleLoadClipboard = async () => {
    const clip = ((await Clipboard.readText()) ?? "").trim();
    if (!clip) {
      await showToast({ style: Toast.Style.Failure, title: "Clipboard is empty" });
      return;
    }
    await runParse(clip);
  };

  const handleLoadSelection = async () => {
    try {
      const sel = (await getSelectedText()).trim();
      if (!sel) {
        await showToast({ style: Toast.Style.Failure, title: "No text selected" });
        return;
      }
      await runParse(sel);
    } catch (err) {
      await showFailureToast(err, { title: "Could not read selected text" });
    }
  };

  if (isLoading) {
    return (
      <ParsingEventView
        promptText={promptText}
        modelLabel={modelLabel}
        mode="reparse"
        isRoot={false}
        cancelTitle="Back to Prompt"
        onCancel={() => {
          parseRequestIdRef.current += 1;
          activeAbortRef.current?.abort();
          void activeToastRef.current?.hide();
          activeToastRef.current = null;
          setIsLoading(false);
        }}
      />
    );
  }

  return (
    <Form
      isLoading={isLoading}
      navigationTitle="Refine Prompt"
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Parse with AI" icon={Icon.Stars} onSubmit={() => void runParse(promptText)} />
          <Action
            title="Back to Visual Preview"
            icon={Icon.Eye}
            shortcut={{ modifiers: ["cmd"], key: "b" }}
            onAction={pop}
          />
          <Action
            title="Paste & Parse Clipboard"
            icon={Icon.Clipboard}
            shortcut={{ modifiers: ["cmd", "shift"], key: "v" }}
            onAction={() => void handleLoadClipboard()}
          />
          <Action
            title="Parse Selected Text"
            icon={Icon.Text}
            shortcut={{ modifiers: ["cmd", "shift"], key: "s" }}
            onAction={() => void handleLoadSelection()}
          />
          <Action
            title="Retry Calendar Access"
            icon={Icon.ArrowClockwise}
            shortcut={{ modifiers: ["cmd", "shift"], key: "c" }}
            onAction={() => void handleReloadCalendars()}
          />
          <Action
            title="Open Extension Preferences"
            icon={Icon.Gear}
            shortcut={{ modifiers: ["cmd", "shift"], key: "," }}
            onAction={openExtensionPreferences}
          />
        </ActionPanel>
      }
    >
      <Form.TextArea
        id="prompt"
        title="Natural Language"
        placeholder="e.g. Dinner with Sam next Thursday 7pm at Nopa remind me 30m before — or paste an email / Slack message"
        value={promptText}
        onChange={setPromptText}
        autoFocus
      />
      <Form.Description
        title="Model"
        text={`${modelLabel} · Writes to macOS Calendar (two-way synced with Google Calendar)`}
      />
      {calendarError && <Form.Description title="Calendar Status" text={`${calendarError} (Press ⌘⇧C to retry.)`} />}
    </Form>
  );
}

// =========================================================================
// PUSHED SCREEN: FULL EDIT FORM (EDGE CASES)
// =========================================================================
interface EditEventFormProps {
  initialDraft: EventDraft;
  calendars: CalendarInfo[];
  calendarsLoaded: boolean;
  calendarError: string | null;
  prefs: Preferences;
  modelLabel: string;
  saveLockRef: MutableRefObject<WorkflowSaveLock>;
  onDraftChange: (draft: EventDraft) => void;
  onCalendarsReloaded: (calendars: CalendarInfo[], error: string | null, loaded: boolean) => void;
  onSaved: (confirmation: SavedConfirmationState) => void;
}

function EditEventForm({
  initialDraft,
  calendars: initialCalendars,
  calendarsLoaded: initialCalendarsLoaded,
  calendarError: initialCalendarError,
  prefs,
  modelLabel,
  saveLockRef,
  onDraftChange,
  onCalendarsReloaded,
  onSaved,
}: EditEventFormProps) {
  const { pop } = useNavigation();
  const [draft, setDraft] = useState<EventDraft>(initialDraft);
  const [calendars, setCalendars] = useState<CalendarInfo[]>(initialCalendars);
  const [calendarsLoaded, setCalendarsLoaded] = useState<boolean>(initialCalendarsLoaded);
  const [calendarError, setCalendarError] = useState<string | null>(initialCalendarError);
  const [isLoading, setIsLoading] = useState<boolean>(false);

  const alertOptions = useMemo(() => buildAlertOptions(draft.alertValue), [draft.alertValue]);

  const updateDraft = useCallback(
    (updater: (prev: EventDraft) => EventDraft) => {
      setDraft((prev) => {
        const next = updater(prev);
        onDraftChange(next);
        return next;
      });
    },
    [onDraftChange],
  );

  const handleReloadCalendars = useCallback(
    async (showSuccessToast = true) => {
      try {
        const [loaded, savedDefault] = await Promise.all([listCalendars(), getSavedDefaultCalendar()]);
        setCalendars(loaded);
        setCalendarsLoaded(true);
        setCalendarError(null);
        onCalendarsReloaded(loaded, null, true);
        updateDraft((prev) => {
          if (prev.calendarId && loaded.some((c) => c.id === prev.calendarId)) {
            return prev;
          }
          const resolved = resolveCalendarSelection(loaded, null, savedDefault.calendarLabel, savedDefault.calendarId);
          return { ...prev, calendarId: resolved.calendarId ?? "" };
        });
        if (showSuccessToast) {
          await showToast({
            style: Toast.Style.Success,
            title: `Loaded ${loaded.length} ${loaded.length === 1 ? "calendar" : "calendars"}`,
          });
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        const isTimeout = err instanceof EventKitError && err.code === "PERMISSION_TIMEOUT";
        setCalendarsLoaded(true);
        setCalendarError(msg);
        onCalendarsReloaded(calendars, msg, true);
        await showFailureToast(err, {
          title: isTimeout ? "Calendar permission timed out" : "Calendar access needed",
        });
      }
    },
    [calendars, onCalendarsReloaded, updateDraft],
  );

  const handleSave = async () => {
    if (saveLockRef.current.inFlight || saveLockRef.current.committed) return;
    saveLockRef.current.inFlight = true;
    setIsLoading(true);
    try {
      const created = await saveEventDraft(
        draft,
        calendars,
        calendarsLoaded,
        calendarError,
        saveLockRef.current,
        () => {
          void handleReloadCalendars(false);
        },
      );
      if (created) {
        const matchedCal = calendars.find((c) => c.id === created.calendarId || c.id === draft.calendarId);
        onSaved({
          created,
          draft,
          calendarColor: matchedCal?.color,
        });
        pop();
      }
    } finally {
      if (!saveLockRef.current.committed) {
        saveLockRef.current.inFlight = false;
      }
      setIsLoading(false);
    }
  };

  return (
    <Form
      isLoading={isLoading}
      navigationTitle="Edit Event Details"
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title={isLoading ? "Saving…" : "Save Event"}
            icon={Icon.Calendar}
            onSubmit={() => void handleSave()}
          />
          <Action
            title="Back to Visual Preview"
            icon={Icon.Eye}
            shortcut={{ modifiers: ["cmd"], key: "b" }}
            onAction={pop}
          />
          <Action.Push
            title="Refine Prompt"
            icon={Icon.Pencil}
            shortcut={{ modifiers: ["cmd"], key: "r" }}
            target={
              <RefinePromptForm
                initialPrompt={draft.promptText}
                calendars={calendars}
                calendarError={calendarError}
                prefs={prefs}
                modelLabel={modelLabel}
                onParsed={(nextDraft) => {
                  setDraft(nextDraft);
                  onDraftChange(nextDraft);
                }}
                onCalendarsReloaded={(loaded, err, isLoaded) => {
                  setCalendars(loaded);
                  setCalendarsLoaded(isLoaded);
                  setCalendarError(err);
                  onCalendarsReloaded(loaded, err, isLoaded);
                }}
              />
            }
          />
          <Action.Push
            title="Set Default Calendar"
            icon={Icon.Star}
            target={
              <DefaultCalendarPicker
                onCalendarsLoaded={(loadedCalendars) => {
                  setCalendars(loadedCalendars);
                  setCalendarsLoaded(true);
                  setCalendarError(null);
                  onCalendarsReloaded(loadedCalendars, null, true);
                }}
                onSelected={(cal, loadedCalendars) => {
                  setCalendars(loadedCalendars);
                  setCalendarsLoaded(true);
                  setCalendarError(null);
                  onCalendarsReloaded(loadedCalendars, null, true);
                  if (cal) {
                    updateDraft((prev) => ({ ...prev, calendarId: cal.id }));
                  }
                }}
              />
            }
          />
          <Action
            title="Retry Calendar Access"
            icon={Icon.ArrowClockwise}
            shortcut={{ modifiers: ["cmd", "shift"], key: "c" }}
            onAction={() => void handleReloadCalendars(true)}
          />
          <Action
            title="Open Extension Preferences"
            icon={Icon.Gear}
            shortcut={{ modifiers: ["cmd", "shift"], key: "," }}
            onAction={openExtensionPreferences}
          />
        </ActionPanel>
      }
    >
      {calendarError && (
        <Form.Description
          title="Calendar Access"
          text={`${calendarError} (Press ⌘⇧C to retry without losing your edits.)`}
        />
      )}
      {!calendarError && calendarsLoaded && calendars.length === 0 && (
        <Form.Description
          title="Calendar Access"
          text="No writable calendars were found in macOS Calendar. Enable a writable calendar and press ⌘⇧C to refresh."
        />
      )}

      <Form.TextField
        id="title"
        title="Title"
        placeholder="Event title"
        value={draft.title}
        onChange={(value) => updateDraft((prev) => ({ ...prev, title: value }))}
      />

      {calendars.length > 0 && (
        <Form.Dropdown
          id="calendarId"
          title="Calendar"
          value={draft.calendarId}
          onChange={(value) => {
            if (value === draft.calendarId) return;
            updateDraft((prev) => ({ ...prev, calendarId: value }));
            const chosen = calendars.find((c) => c.id === value);
            if (chosen) {
              void saveDefaultCalendar(chosen).catch((err) => {
                void showFailureToast(err, { title: "Failed to save default calendar" });
              });
            }
          }}
        >
          {!draft.calendarId && <Form.Dropdown.Item value="" title="Select a calendar…" />}
          {calendars.map((cal) => (
            <Form.Dropdown.Item
              key={cal.id}
              value={cal.id}
              title={cal.source ? `${cal.title} (${cal.source})` : cal.title}
              icon={{ source: Icon.Dot, tintColor: cal.color }}
            />
          ))}
        </Form.Dropdown>
      )}

      <Form.Checkbox
        id="isAllDay"
        label="All-day event"
        value={draft.isAllDay}
        onChange={(checked) => updateDraft((prev) => toggleAllDayDraft(prev, checked, prefs.defaultDurationMinutes))}
      />

      <Form.DatePicker
        id="startDate"
        title="Starts"
        type={draft.isAllDay ? Form.DatePicker.Type.Date : Form.DatePicker.Type.DateTime}
        value={draft.startDate}
        onChange={(newStart) => {
          if (!newStart) return;
          updateDraft((prev) => {
            const prevDuration = Math.max(60_000, prev.endDate.getTime() - prev.startDate.getTime());
            let nextEnd = prev.endDate;
            if (!prev.isAllDay && newStart.getTime() >= prev.endDate.getTime()) {
              nextEnd = new Date(newStart.getTime() + prevDuration);
            } else if (prev.isAllDay && formatLocalDateOnly(newStart) > formatLocalDateOnly(prev.endDate)) {
              nextEnd = newStart;
            }
            return {
              ...prev,
              startDate: newStart,
              endDate: nextEnd,
              alternateDates: [],
              sourceTimezone: null,
              sourceTimeSummary: null,
            };
          });
        }}
      />

      <Form.DatePicker
        id="endDate"
        title="Ends"
        type={draft.isAllDay ? Form.DatePicker.Type.Date : Form.DatePicker.Type.DateTime}
        value={draft.endDate}
        onChange={(newEnd) => {
          if (newEnd) {
            updateDraft((prev) => ({
              ...prev,
              endDate: newEnd,
              sourceTimezone: null,
              sourceTimeSummary: null,
            }));
          }
        }}
      />

      <Form.Separator />

      <Form.TextField
        id="location"
        title="Location"
        placeholder="Optional location or room"
        value={draft.location}
        onChange={(value) => updateDraft((prev) => ({ ...prev, location: value }))}
      />

      <Form.Dropdown
        id="alert"
        title="Alert"
        value={draft.alertValue}
        onChange={(value) => updateDraft((prev) => ({ ...prev, alertValue: value }))}
      >
        {alertOptions.map((opt) => (
          <Form.Dropdown.Item key={opt.value} value={opt.value} title={opt.title} />
        ))}
      </Form.Dropdown>

      <Form.TextField
        id="url"
        title="URL"
        placeholder="Optional meeting link"
        value={draft.url}
        onChange={(value) => updateDraft((prev) => ({ ...prev, url: value }))}
      />

      <Form.TextArea
        id="notes"
        title="Notes"
        placeholder="Optional notes"
        value={draft.notes}
        onChange={(value) => updateDraft((prev) => ({ ...prev, notes: value }))}
      />
    </Form>
  );
}

// =========================================================================
// VISUAL CONFIRMATION SCREEN (PUSHED FROM PROMPT, OR ROOT WHEN LAUNCHED DIRECTLY)
// =========================================================================
interface ConfirmEventViewProps {
  initialDraft: EventDraft;
  calendars: CalendarInfo[];
  calendarsLoaded: boolean;
  calendarError: string | null;
  prefs: Preferences;
  modelLabel: string;
  isRoot: boolean;
  saveLockRef: MutableRefObject<WorkflowSaveLock>;
  forceDayView?: boolean;
  entryFromMonthVariant?: "month" | "far";
  initialSchedule?: ScheduleSnapshot;
  onDraftSync?: (draft: EventDraft) => void;
  onReturnFromDayView?: (snapshot: VizViewSnapshot) => void;
  onScheduleSynced?: (snapshot: ScheduleSnapshot) => void;
  onCalendarsReloaded?: (calendars: CalendarInfo[], error: string | null, loaded: boolean) => void;
  onPromptUpdated?: (promptText: string) => void;
  onSaved?: (confirmation: SavedConfirmationState) => void;
  onAddAnother?: () => void;
}

function ConfirmEventView({
  initialDraft,
  calendars: initialCalendars,
  calendarsLoaded: initialCalendarsLoaded,
  calendarError: initialCalendarError,
  prefs,
  modelLabel,
  isRoot,
  saveLockRef,
  forceDayView = false,
  entryFromMonthVariant,
  initialSchedule,
  onDraftSync,
  onReturnFromDayView,
  onScheduleSynced,
  onCalendarsReloaded,
  onPromptUpdated,
  onSaved,
  onAddAnother,
}: ConfirmEventViewProps) {
  const { push, pop } = useNavigation();
  const [draft, setDraft] = useState<EventDraft>(initialDraft);
  const [calendars, setCalendars] = useState<CalendarInfo[]>(initialCalendars);
  const [calendarsLoaded, setCalendarsLoaded] = useState<boolean>(initialCalendarsLoaded);
  const [calendarError, setCalendarError] = useState<string | null>(initialCalendarError);
  const [isBusy, setIsBusy] = useState<boolean>(false);
  const [savedConfirmation, setSavedConfirmation] = useState<SavedConfirmationState | null>(null);
  const [lockedToMonthView, setLockedToMonthView] = useState<boolean>(() =>
    shouldStartInMonthView(initialDraft, forceDayView),
  );
  const [frameTick, setFrameTick] = useState<number>(0);

  // Minute-aligned clock tick so NOW line, "In progress" badge, and midnight rollover stay fresh (P3 #3).
  const [clockMinute, setClockMinute] = useState<number>(() => Math.floor(Date.now() / 60_000));
  useEffect(() => {
    let intervalId: ReturnType<typeof setInterval> | null = null;
    const msUntilNextMinute = 60_000 - (Date.now() % 60_000) + 50;
    const timeoutId = setTimeout(() => {
      setClockMinute(Math.floor(Date.now() / 60_000));
      intervalId = setInterval(() => {
        setClockMinute(Math.floor(Date.now() / 60_000));
      }, 60_000);
    }, msUntilNextMinute);
    return () => {
      clearTimeout(timeoutId);
      if (intervalId) clearInterval(intervalId);
    };
  }, []);
  const now = useMemo(() => {
    void clockMinute;
    return new Date();
  }, [clockMinute]);

  const timeAxisRef = useRef<TimeAxisWindow | null>(
    initialDraft.isAllDay ? null : computeStableTimeAxis(initialDraft.startDate, initialDraft.endDate, null, 8),
  );
  const latestSnapshotRef = useRef<VizViewSnapshot | null>(null);
  const onReturnFromDayViewRef = useRef(onReturnFromDayView);
  onReturnFromDayViewRef.current = onReturnFromDayView;

  // Single authoritative transition controller (P2 #1, P2 #2).
  const transitionStateRef = useRef<TransitionControllerState | null>(null);
  if (transitionStateRef.current === null) {
    if (forceDayView && entryFromMonthVariant && !initialDraft.isAllDay) {
      const initialDayKey = formatLocalDateOnly(initialDraft.startDate);
      const initialConflicts = detectConflicts(
        initialDraft.startDate,
        initialDraft.endDate,
        false,
        initialSchedule?.result.events ?? [],
      );
      const hasInitialConflict = initialConflicts.overlappingTimed.length > 0;
      const splitEventKeys = initialConflicts.overlappingTimed.map((c) => getExistingEventKey(c.event));
      const overlapLabel = hasInitialConflict
        ? initialConflicts.overlappingTimed.length === 1
          ? `${initialConflicts.overlappingTimed[0].overlapMinutes}m Overlap`
          : `${initialConflicts.overlappingTimed.length} Overlaps`
        : undefined;
      transitionStateRef.current = createTransitionControllerState({
        type: "month-day-zoom",
        direction: "month-to-day",
        monthVariant: entryFromMonthVariant,
        monthDayKey: initialDayKey,
        dayKey: initialDayKey,
        fromStart: initialDraft.startDate,
        fromEnd: initialDraft.endDate,
        toStart: initialDraft.startDate,
        toEnd: initialDraft.endDate,
        daySideConflict: hasInitialConflict,
        splitEventKeys,
        overlapLabel,
        startZoomT: 0,
        stepIndex: 0,
      });
    } else {
      transitionStateRef.current = createTransitionControllerState(null);
    }
  }

  const isParsingRef = useRef<boolean>(false);
  const [isReparsing, setIsReparsing] = useState<boolean>(false);
  const activeAbortRef = useRef<AbortController | null>(null);
  const activeToastRef = useRef<Toast | null>(null);
  const parseRequestIdRef = useRef<number>(0);
  const didMountDraftSyncRef = useRef<boolean>(false);
  const cachedScheduleRef = useRef<ScheduleSnapshot | null>(initialSchedule ?? null);

  useEffect(() => {
    return () => {
      parseRequestIdRef.current += 1;
      activeAbortRef.current?.abort();
      void activeToastRef.current?.hide();
      if (
        forceDayView &&
        !saveLockRef.current.inFlight &&
        !saveLockRef.current.committed &&
        latestSnapshotRef.current
      ) {
        onReturnFromDayViewRef.current?.(latestSnapshotRef.current);
      }
    };
  }, [forceDayView, saveLockRef]);

  useEffect(() => {
    if (!didMountDraftSyncRef.current) {
      didMountDraftSyncRef.current = true;
      return;
    }
    onDraftSync?.(draft);
  }, [draft, onDraftSync]);

  const selectedCalendar = useMemo(
    () => calendars.find((c) => c.id === draft.calendarId) ?? null,
    [calendars, draft.calendarId],
  );
  const alertOptions = useMemo(() => buildAlertOptions(draft.alertValue), [draft.alertValue]);

  const preferMonthView = !forceDayView && lockedToMonthView;

  const contextWindow = useMemo(
    () => computeContextWindow(draft.startDate, draft.endDate, draft.isAllDay, now, preferMonthView),
    [draft.startDate, draft.endDate, draft.isAllDay, now, preferMonthView],
  );
  const focusWindow = useMemo(
    () => computeFocusWindow(draft.startDate, draft.endDate, draft.isAllDay),
    [draft.startDate, draft.endDate, draft.isAllDay],
  );

  // Read access is independent of whether writable calendars exist (P2 #20).
  // Never disable Day View's fetch permanently with an inherited snapshot (P1 #8).
  const canFetchSchedule = Boolean(calendarsLoaded && !calendarError);
  const {
    data: fetchedSchedule,
    isLoading: isScheduleLoading,
    error: scheduleError,
    revalidate: revalidateSchedule,
  } = usePromise(
    async (windowStart: string, windowEnd: string, focusStartDate: string, focusEndDate: string) => {
      const result = await listCalendarEvents(windowStart, windowEnd, { focusStartDate, focusEndDate });
      return {
        result,
        requestWindowStartMs: Date.parse(windowStart),
        requestWindowEndMs: Date.parse(windowEnd),
        focusStartMs: Date.parse(focusStartDate),
        focusEndMs: Date.parse(focusEndDate),
        fetchedAt: Date.now(),
      } as ScheduleSnapshot;
    },
    [contextWindow.windowStart, contextWindow.windowEnd, focusWindow.focusStartDate, focusWindow.focusEndDate],
    {
      execute: canFetchSchedule,
    },
  );

  useEffect(() => {
    if (!fetchedSchedule) return;
    if (!cachedScheduleRef.current || fetchedSchedule.fetchedAt >= cachedScheduleRef.current.fetchedAt) {
      cachedScheduleRef.current = fetchedSchedule;
    }
    onScheduleSynced?.(fetchedSchedule);
  }, [fetchedSchedule, onScheduleSynced]);

  const { activeSchedule, scheduleStatus } = useMemo(() => {
    const reqWinStartMs = Date.parse(contextWindow.windowStart);
    const reqWinEndMs = Date.parse(contextWindow.windowEnd);
    const reqFocusStartMs = Date.parse(focusWindow.focusStartDate);
    const reqFocusEndMs = Date.parse(focusWindow.focusEndDate);

    const candidates = [fetchedSchedule, cachedScheduleRef.current, initialSchedule]
      .filter((s): s is ScheduleSnapshot => Boolean(s))
      .sort((a, b) => b.fetchedAt - a.fetchedAt);

    // Prefer a fresh snapshot covering both the display window and exact focus interval,
    // falling back to a cached snapshot that still covers the draft's focus interval while
    // a broader display window loads (P2 #4). Never present an uncovered window as ready.
    const fullMatch = candidates.find((c) =>
      snapshotCoversDisplayWindow(c, reqWinStartMs, reqWinEndMs, reqFocusStartMs, reqFocusEndMs),
    );
    const focusMatch = fullMatch ?? candidates.find((c) => snapshotCoversFocus(c, reqFocusStartMs, reqFocusEndMs));

    if (calendarError) {
      return { activeSchedule: null as ScheduleSnapshot | null, scheduleStatus: "error" as ScheduleStatus };
    }
    if (!canFetchSchedule) {
      return { activeSchedule: null as ScheduleSnapshot | null, scheduleStatus: "loading" as ScheduleStatus };
    }
    if (scheduleError && !fullMatch) {
      return {
        activeSchedule: focusMatch ?? null,
        scheduleStatus: "error" as ScheduleStatus,
      };
    }
    if (!focusMatch) {
      return { activeSchedule: null as ScheduleSnapshot | null, scheduleStatus: "loading" as ScheduleStatus };
    }
    if (!focusMatch.result.focusCovered) {
      return { activeSchedule: focusMatch, scheduleStatus: "partial" as ScheduleStatus };
    }
    return { activeSchedule: focusMatch, scheduleStatus: "ready" as ScheduleStatus };
  }, [
    calendarError,
    canFetchSchedule,
    contextWindow.windowEnd,
    contextWindow.windowStart,
    fetchedSchedule,
    focusWindow.focusEndDate,
    focusWindow.focusStartDate,
    initialSchedule,
    scheduleError,
  ]);

  const existingEvents: ExistingCalendarEvent[] = useMemo(
    () => (scheduleStatus === "ready" || scheduleStatus === "partial" ? (activeSchedule?.result.events ?? []) : []),
    [activeSchedule, scheduleStatus],
  );

  const handleCalendarsSync = useCallback(
    (loaded: CalendarInfo[], err: string | null, isLoaded: boolean) => {
      setCalendars(loaded);
      setCalendarsLoaded(isLoaded);
      setCalendarError(err);
      onCalendarsReloaded?.(loaded, err, isLoaded);
    },
    [onCalendarsReloaded],
  );

  const reloadCalendars = useCallback(
    async (showSuccessToast = false) => {
      try {
        const [loaded, savedDefault] = await Promise.all([listCalendars(), getSavedDefaultCalendar()]);
        handleCalendarsSync(loaded, null, true);
        setDraft((prev) => {
          if (prev.calendarId && loaded.some((c) => c.id === prev.calendarId)) {
            return prev;
          }
          const resolved = resolveCalendarSelection(loaded, null, savedDefault.calendarLabel, savedDefault.calendarId);
          return { ...prev, calendarId: resolved.calendarId ?? "" };
        });
        // Always revalidate schedule events alongside calendar reload (P1 #8).
        void revalidateSchedule();
        if (showSuccessToast) {
          await showToast({
            style: Toast.Style.Success,
            title:
              loaded.length === 0
                ? "Refreshed schedule (0 writable calendars)"
                : `Refreshed ${loaded.length} ${loaded.length === 1 ? "calendar" : "calendars"} & schedule`,
          });
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        const isTimeout = err instanceof EventKitError && err.code === "PERMISSION_TIMEOUT";
        handleCalendarsSync(calendars, msg, true);
        await showFailureToast(err, {
          title: isTimeout ? "Calendar permission timed out" : "Calendar access needed",
        });
      }
    },
    [calendars, handleCalendarsSync, revalidateSchedule],
  );

  const applyNewDraft = useCallback(
    (nextDraft: EventDraft) => {
      setDraft(nextDraft);
      setLockedToMonthView(shouldStartInMonthView(nextDraft, forceDayView));
      timeAxisRef.current = nextDraft.isAllDay
        ? null
        : computeStableTimeAxis(nextDraft.startDate, nextDraft.endDate, null, 8);
      transitionStateRef.current = resetTransitionController(
        transitionStateRef.current ?? createTransitionControllerState(null),
      );
      setFrameTick((v) => v + 1);
      onPromptUpdated?.(nextDraft.promptText);
    },
    [forceDayView, onPromptUpdated],
  );

  const handleReparse = useCallback(async () => {
    const cleaned = draft.promptText.trim();
    if (!cleaned) return;

    activeAbortRef.current?.abort();
    const controller = new AbortController();
    activeAbortRef.current = controller;
    const reqId = ++parseRequestIdRef.current;

    isParsingRef.current = true;
    setIsReparsing(true);
    setIsBusy(true);
    const toast = await showToast({
      style: Toast.Style.Animated,
      title: "Reparsing event…",
      message: modelLabel,
    });
    activeToastRef.current = toast;

    try {
      const parsed = await parseNaturalLanguageEvent(cleaned, prefs, calendars, new Date(), controller.signal);
      if (reqId !== parseRequestIdRef.current || controller.signal.aborted) {
        return;
      }
      const nextDraft = await buildDraftFromParsed(parsed, cleaned, calendars);
      // Re-check cancellation after async default-calendar lookup (P2 #17).
      if (reqId !== parseRequestIdRef.current || controller.signal.aborted) {
        return;
      }
      applyNewDraft(nextDraft);
      toast.style = Toast.Style.Success;
      toast.title = "Ready to confirm";
      toast.message = formatParseReadyToastMessage(nextDraft, forceDayView);
      activeToastRef.current = null;
    } catch (err) {
      if (reqId !== parseRequestIdRef.current || controller.signal.aborted) {
        return;
      }
      const message = err instanceof Error ? err.message : String(err);
      toast.style = Toast.Style.Failure;
      toast.title = "Failed to parse event";
      toast.message = message;
      activeToastRef.current = null;
      if (message.toLowerCase().includes("api key")) {
        toast.primaryAction = {
          title: "Open Preferences",
          onAction: () => openExtensionPreferences(),
        };
      }
    } finally {
      if (reqId === parseRequestIdRef.current) {
        isParsingRef.current = false;
        setIsReparsing(false);
        setIsBusy(false);
      }
    }
  }, [applyNewDraft, calendars, draft.promptText, forceDayView, modelLabel, prefs]);

  const handleSnapToDateKey = useCallback((targetDateKey: string) => {
    setDraft((prev) => {
      const prevKey = formatLocalDateOnly(prev.startDate);
      if (targetDateKey === prevKey) return prev;
      const snapped = snapEventRangeToDateKey(prev.startDate, prev.endDate, targetDateKey, prev.isAllDay);
      if (!snapped) return prev;
      const nextAlts = prev.alternateDates.filter((k) => k !== targetDateKey);
      if (!nextAlts.includes(prevKey)) nextAlts.push(prevKey);
      nextAlts.sort();
      return {
        ...prev,
        startDate: snapped.startDate,
        endDate: snapped.endDate,
        alternateDates: nextAlts,
        sourceTimezone: null,
        sourceTimeSummary: null,
      };
    });
  }, []);

  // Separate explicit alternate-date snapping (⌥←/⌥→) from fixed ±7d week moves (⌥↑/⌥↓) (P2 #16).
  // All shifts are DST-safe and clear stale timezone conversion metadata (P1 #6, P3 #8).
  const handleNudgeDays = useCallback(
    (deltaDays: number, useAlternates = false) => {
      if (useAlternates && draft.alternateDates.length > 0) {
        const currentKey = formatLocalDateOnly(draft.startDate);
        const candidates =
          deltaDays < 0
            ? draft.alternateDates.filter((k) => k < currentKey).sort()
            : draft.alternateDates.filter((k) => k > currentKey).sort();
        const picked = deltaDays < 0 ? candidates[candidates.length - 1] : candidates[0];
        if (picked) {
          handleSnapToDateKey(picked);
          return;
        }
      }
      setDraft((prev) => {
        const shifted = shiftEventRangeByDays(prev.startDate, prev.endDate, deltaDays, prev.isAllDay);
        return {
          ...prev,
          startDate: shifted.startDate,
          endDate: shifted.endDate,
          alternateDates: [],
          sourceTimezone: null,
          sourceTimeSummary: null,
        };
      });
    },
    [draft.alternateDates, draft.startDate, handleSnapToDateKey],
  );

  const handleShiftMinutes = useCallback((deltaMinutes: number) => {
    setDraft((prev) => {
      if (prev.isAllDay) return prev;
      const deltaMs = deltaMinutes * 60_000;
      return {
        ...prev,
        startDate: new Date(prev.startDate.getTime() + deltaMs),
        endDate: new Date(prev.endDate.getTime() + deltaMs),
        sourceTimezone: null,
        sourceTimeSummary: null,
      };
    });
  }, []);

  const handleSetDurationMinutes = useCallback((minutes: number) => {
    setDraft((prev) => {
      if (prev.isAllDay) return prev;
      return {
        ...prev,
        endDate: new Date(prev.startDate.getTime() + minutes * 60_000),
        sourceTimezone: null,
        sourceTimeSummary: null,
      };
    });
  }, []);

  const handleToggleAllDay = useCallback(() => {
    setDraft((prev) => toggleAllDayDraft(prev, !prev.isAllDay, prefs.defaultDurationMinutes));
  }, [prefs.defaultDurationMinutes]);

  // Preserve exact draft duration (e.g. 5m stays 5m, never inflated to 15m) (P2 #10).
  const handleSnapToFreeSlot = useCallback((freeStart: Date) => {
    setDraft((prev) => {
      const durationMs = Math.max(60_000, prev.endDate.getTime() - prev.startDate.getTime());
      return {
        ...prev,
        startDate: freeStart,
        endDate: new Date(freeStart.getTime() + durationMs),
        sourceTimezone: null,
        sourceTimeSummary: null,
      };
    });
    void showToast({
      style: Toast.Style.Success,
      title: `Moved to ${formatTimeShort(freeStart)}`,
    });
  }, []);

  const handleSave = async () => {
    if (saveLockRef.current.inFlight || saveLockRef.current.committed || isParsingRef.current) return;
    saveLockRef.current.inFlight = true;
    setIsBusy(true);
    try {
      const created = await saveEventDraft(
        draft,
        calendars,
        calendarsLoaded,
        calendarError,
        saveLockRef.current,
        () => {
          void reloadCalendars(false);
        },
      );
      if (created) {
        const confirmation: SavedConfirmationState = {
          created,
          draft,
          calendarColor: selectedCalendar?.color,
        };
        if (forceDayView && onSaved) {
          onSaved(confirmation);
          pop();
        } else {
          setSavedConfirmation(confirmation);
        }
      }
    } finally {
      if (!saveLockRef.current.committed) {
        saveLockRef.current.inFlight = false;
      }
      setIsBusy(false);
    }
  };

  // Authoritative pure transition planner (P2 #1, P2 #2, P2 #3).
  const transitionOutcome = useMemo(() => {
    void frameTick;
    return planVizTransition(transitionStateRef.current ?? createTransitionControllerState(null), {
      draft,
      existingEvents,
      now,
      forceDayView,
      preferMonthView,
    });
  }, [draft, existingEvents, now, forceDayView, preferMonthView, frameTick]);

  const vizTransitionPlan = transitionOutcome.plan;

  useEffect(() => {
    transitionStateRef.current = transitionOutcome.nextState;
    latestSnapshotRef.current = vizTransitionPlan.snapshot;

    if (
      !forceDayView &&
      !lockedToMonthView &&
      vizTransitionPlan.snapshot &&
      (vizTransitionPlan.snapshot.kind === "month" || vizTransitionPlan.snapshot.kind === "far")
    ) {
      setLockedToMonthView(true);
    }

    const tr = vizTransitionPlan.effectiveTransition;
    if (!tr) {
      return;
    }

    const timer = setTimeout(() => {
      const current = transitionStateRef.current;
      if (!current) return;
      const { nextState, changed } = advanceTransitionTick(current, tr.id, tr.stepIndex);
      if (changed) {
        transitionStateRef.current = nextState;
        setFrameTick((v) => v + 1);
      }
    }, getTransitionFrameMs(tr.type));

    return () => {
      clearTimeout(timer);
    };
  }, [transitionOutcome, vizTransitionPlan, forceDayView, lockedToMonthView]);

  const viz = useMemo(() => {
    const stableAxis = draft.isAllDay
      ? null
      : computeStableTimeAxis(draft.startDate, draft.endDate, timeAxisRef.current, 8);
    if (!draft.isAllDay) {
      timeAxisRef.current = stableAxis;
    }
    return renderEventVisualization({
      title: draft.title || "Untitled Event",
      startDate: draft.startDate,
      endDate: draft.endDate,
      isAllDay: draft.isAllDay,
      now,
      calendarTitle: selectedCalendar?.title,
      calendarColor: selectedCalendar?.color,
      location: draft.location,
      sourceTimezone: draft.sourceTimezone,
      sourceTimeSummary: draft.sourceTimeSummary,
      alternateDates: draft.alternateDates,
      existingEvents,
      scheduleStatus,
      appearance: environment.appearance,
      timeAxis: stableAxis,
      dayTransition: vizTransitionPlan.dayFrame,
      weekDayZoom: vizTransitionPlan.weekDayZoomFrame,
      weekSlide: vizTransitionPlan.weekSlideFrame,
      monthSlide: vizTransitionPlan.monthSlideFrame,
      weekMonthMorph: vizTransitionPlan.weekMonthMorphFrame,
      monthDayZoom: vizTransitionPlan.monthDayZoomFrame,
      monthFarMorph: vizTransitionPlan.monthFarMorphFrame,
      forceDayView,
      preferMonthView,
    });
  }, [
    draft.title,
    draft.startDate,
    draft.endDate,
    draft.isAllDay,
    draft.location,
    draft.sourceTimezone,
    draft.sourceTimeSummary,
    draft.alternateDates,
    now,
    selectedCalendar?.title,
    selectedCalendar?.color,
    existingEvents,
    scheduleStatus,
    vizTransitionPlan.dayFrame,
    vizTransitionPlan.weekDayZoomFrame,
    vizTransitionPlan.weekSlideFrame,
    vizTransitionPlan.monthSlideFrame,
    vizTransitionPlan.weekMonthMorphFrame,
    vizTransitionPlan.monthDayZoomFrame,
    vizTransitionPlan.monthFarMorphFrame,
    forceDayView,
    preferMonthView,
  ]);

  const handleChildDraftSync = useCallback((nextDraft: EventDraft) => {
    setDraft(nextDraft);
    if (transitionStateRef.current) {
      transitionStateRef.current = clearActiveTransitionOnly(transitionStateRef.current);
    }
  }, []);

  const handleChildScheduleSynced = useCallback((snapshot: ScheduleSnapshot) => {
    if (!cachedScheduleRef.current || snapshot.fetchedAt >= cachedScheduleRef.current.fetchedAt) {
      cachedScheduleRef.current = snapshot;
    }
  }, []);

  const handleReturnFromDayView = useCallback(
    (returnedDaySnapshot: VizViewSnapshot) => {
      transitionStateRef.current = applyReturnedDaySnapshot(
        transitionStateRef.current ?? createTransitionControllerState(null),
        returnedDaySnapshot,
      );
      setFrameTick((v) => v + 1);
      // Revalidate schedule on return from Day View so parent stays fresh (P1 #8).
      if (canFetchSchedule) {
        void revalidateSchedule();
      }
    },
    [canFetchSchedule, revalidateSchedule],
  );

  // Conflict-independent primary Enter action decision (P1 #2, P2 #3).
  const canOpenDayView = computeCanOpenDayView(draft, forceDayView, preferMonthView, now);

  const handleChildSaved = useCallback(
    (confirmation: SavedConfirmationState) => {
      setSavedConfirmation(confirmation);
      if (forceDayView && onSaved) {
        onSaved(confirmation);
      }
    },
    [forceDayView, onSaved],
  );

  const handleAddAnother = useCallback(() => {
    if (forceDayView) {
      pop();
      onAddAnother?.();
      return;
    }
    if (onAddAnother) {
      onAddAnother();
      return;
    }
    pop();
  }, [forceDayView, onAddAnother, pop]);

  const dayViewTarget = (
    <ConfirmEventView
      initialDraft={draft}
      calendars={calendars}
      calendarsLoaded={calendarsLoaded}
      calendarError={calendarError}
      prefs={prefs}
      modelLabel={modelLabel}
      isRoot={false}
      saveLockRef={saveLockRef}
      forceDayView
      entryFromMonthVariant={viz.kind === "far" ? "far" : viz.kind === "month" ? "month" : undefined}
      initialSchedule={activeSchedule ?? undefined}
      onDraftSync={handleChildDraftSync}
      onReturnFromDayView={handleReturnFromDayView}
      onScheduleSynced={handleChildScheduleSynced}
      onCalendarsReloaded={handleCalendarsSync}
      onPromptUpdated={onPromptUpdated}
      onSaved={handleChildSaved}
      onAddAnother={handleAddAnother}
    />
  );

  const editFormTarget = (
    <EditEventForm
      initialDraft={draft}
      calendars={calendars}
      calendarsLoaded={calendarsLoaded}
      calendarError={calendarError}
      prefs={prefs}
      modelLabel={modelLabel}
      saveLockRef={saveLockRef}
      onDraftChange={setDraft}
      onCalendarsReloaded={handleCalendarsSync}
      onSaved={handleChildSaved}
    />
  );

  const refinePromptTarget = (
    <RefinePromptForm
      initialPrompt={draft.promptText}
      calendars={calendars}
      calendarError={calendarError}
      prefs={prefs}
      modelLabel={modelLabel}
      onParsed={applyNewDraft}
      onCalendarsReloaded={handleCalendarsSync}
    />
  );

  const summaryText = formatEventSummary(draft.startDate, draft.endDate, draft.isAllDay);
  const hasConflict =
    (scheduleStatus === "ready" || scheduleStatus === "partial") && viz.conflicts.overlappingTimed.length > 0;
  const currentDurationMinutes = draft.isAllDay
    ? null
    : Math.round((draft.endDate.getTime() - draft.startDate.getTime()) / 60_000);
  const primarySaveTitle = isBusy
    ? "Saving…"
    : hasConflict
      ? `Save Anyway (${selectedCalendar?.title ?? "Calendar"})`
      : selectedCalendar
        ? `Add to ${selectedCalendar.title}`
        : "Save Event";

  const currentKey = formatLocalDateOnly(draft.startDate);
  const prevAlt = draft.alternateDates
    .filter((k) => k < currentKey)
    .sort()
    .pop();
  const nextAlt = draft.alternateDates.filter((k) => k > currentKey).sort()[0];
  const isTimeVertical =
    !draft.isAllDay &&
    (viz.kind === "same-day" ||
      viz.kind === "week-timed" ||
      viz.kind === "conflict" ||
      viz.kind === "timezone" ||
      viz.kind === "overnight");

  const markdownParts = [`![Calendar preview](${viz.dataUri})`];
  if (calendarError) {
    markdownParts.push(`\n> **Calendar access needed:** ${calendarError} Press \`⌘⇧C\` to retry.`);
  } else if (calendarsLoaded && calendars.length === 0) {
    markdownParts.push(
      `\n> **No writable calendar available:** Enable a writable calendar in macOS Calendar, then press \`⌘⇧C\` to refresh.`,
    );
  } else if (scheduleStatus === "error") {
    markdownParts.push(`\n> **Schedule unavailable:** Could not load nearby events to check for conflicts.`);
  } else if (scheduleStatus === "partial") {
    markdownParts.push(
      `\n> **Schedule partially loaded:** Too many events or too wide a range to verify every conflict.`,
    );
  }

  if (savedConfirmation) {
    return (
      <SavedEventConfirmationView confirmation={savedConfirmation} isRoot={isRoot} onAddAnother={handleAddAnother} />
    );
  }

  if (isReparsing) {
    return (
      <ParsingEventView
        promptText={draft.promptText}
        modelLabel={modelLabel}
        mode="reparse"
        isRoot={isRoot}
        cancelTitle="Cancel Reparse"
        onCancel={() => {
          parseRequestIdRef.current += 1;
          activeAbortRef.current?.abort();
          void activeToastRef.current?.hide();
          activeToastRef.current = null;
          isParsingRef.current = false;
          setIsReparsing(false);
          setIsBusy(false);
        }}
      />
    );
  }

  return (
    <Detail
      isLoading={isBusy || (canFetchSchedule && isScheduleLoading && scheduleStatus === "loading")}
      markdown={markdownParts.join("\n")}
      metadata={
        <Detail.Metadata>
          <Detail.Metadata.Label title="When" text={summaryText} />

          <Detail.Metadata.TagList title="Calendar">
            {selectedCalendar ? (
              <Detail.Metadata.TagList.Item
                text={
                  selectedCalendar.source
                    ? `${selectedCalendar.title} (${selectedCalendar.source})`
                    : selectedCalendar.title
                }
                color={selectedCalendar.color || Color.Blue}
                onAction={
                  calendars.length > 1
                    ? () => {
                        const idx = calendars.findIndex((c) => c.id === draft.calendarId);
                        const next = calendars[(idx + 1) % calendars.length];
                        if (next) {
                          setDraft((prev) => ({ ...prev, calendarId: next.id }));
                          void saveDefaultCalendar(next).catch((err) => {
                            void showFailureToast(err, { title: "Failed to save default calendar" });
                          });
                        }
                      }
                    : undefined
                }
              />
            ) : calendarsLoaded && !calendarError && calendars.length === 0 ? (
              <Detail.Metadata.TagList.Item
                text="No writable calendar (⌘⇧C)"
                color={Color.Orange}
                onAction={() => void reloadCalendars(true)}
              />
            ) : (
              <Detail.Metadata.TagList.Item
                text="Pick Calendar (⌘L)"
                color={Color.Orange}
                onAction={() => push(editFormTarget)}
              />
            )}
          </Detail.Metadata.TagList>

          <Detail.Metadata.TagList title="Schedule">
            {scheduleStatus === "loading" ? (
              <Detail.Metadata.TagList.Item text="Checking schedule…" color={Color.SecondaryText} />
            ) : scheduleStatus === "error" ? (
              <Detail.Metadata.TagList.Item
                text="Schedule unavailable (Retry)"
                color={Color.Orange}
                onAction={() => {
                  if (calendarError) {
                    void reloadCalendars(true);
                  } else {
                    void revalidateSchedule();
                  }
                }}
              />
            ) : scheduleStatus === "partial" ? (
              <>
                {hasConflict && (
                  <Detail.Metadata.TagList.Item
                    text={`Overlaps ${viz.conflicts.overlappingTimed[0].event.title.slice(0, 18)} (${viz.conflicts.overlappingTimed[0].overlapMinutes}m)`}
                    color={Color.Orange}
                  />
                )}
                <Detail.Metadata.TagList.Item
                  text="Schedule partially loaded"
                  color={Color.Orange}
                  onAction={() => void revalidateSchedule()}
                />
              </>
            ) : hasConflict ? (
              <>
                <Detail.Metadata.TagList.Item
                  text={`Overlaps ${viz.conflicts.overlappingTimed[0].event.title.slice(0, 18)} (${viz.conflicts.overlappingTimed[0].overlapMinutes}m)`}
                  color={Color.Orange}
                />
                {viz.conflicts.nextFreeStart && (
                  <Detail.Metadata.TagList.Item
                    text={`⌘S Snap ${formatTimeShort(viz.conflicts.nextFreeStart)}`}
                    color={Color.Green}
                    onAction={() => handleSnapToFreeSlot(viz.conflicts.nextFreeStart!)}
                  />
                )}
              </>
            ) : viz.conflicts.overlappingRangeCount > 0 ? (
              <Detail.Metadata.TagList.Item
                text={`${viz.conflicts.overlappingRangeCount} existing ${viz.conflicts.overlappingRangeCount === 1 ? "event" : "events"} in range`}
                color={Color.Yellow}
              />
            ) : viz.dayEventCount > 0 ? (
              <Detail.Metadata.TagList.Item
                text={`${viz.dayEventCount} other ${viz.dayEventCount === 1 ? "event" : "events"} that day`}
                color={Color.SecondaryText}
              />
            ) : (
              <Detail.Metadata.TagList.Item text="Clear · No conflicts" color={Color.Green} />
            )}
          </Detail.Metadata.TagList>

          {draft.sourceTimezone && draft.sourceTimeSummary && (
            <Detail.Metadata.Label title={`Original (${draft.sourceTimezone})`} text={draft.sourceTimeSummary} />
          )}

          {(draft.location.trim() || draft.alertValue !== "none" || draft.url.trim() || draft.notes.trim()) && (
            <Detail.Metadata.Separator />
          )}

          {draft.location.trim() && <Detail.Metadata.Label title="Location" text={draft.location.trim()} />}
          {draft.alertValue !== "none" && (
            <Detail.Metadata.Label title="Alert" text={formatAlertDisplay(draft.alertValue)} />
          )}
          {draft.url.trim() &&
            (isSafeHttpUrl(draft.url.trim()) ? (
              <Detail.Metadata.Link title="Link" target={draft.url.trim()} text={draft.url.trim()} />
            ) : (
              <Detail.Metadata.Label title="Link" text={draft.url.trim()} />
            ))}
          {draft.notes.trim() && <Detail.Metadata.Label title="Notes" text={draft.notes.trim()} />}

          <Detail.Metadata.Separator />
          <Detail.Metadata.TagList title="Quick Adjust">
            <Detail.Metadata.TagList.Item
              text={prevAlt ? `⌥← ${prevAlt.slice(5)}` : "⌥← −1d"}
              onAction={() => handleNudgeDays(-1, true)}
            />
            <Detail.Metadata.TagList.Item
              text={nextAlt ? `⌥→ ${nextAlt.slice(5)}` : "⌥→ +1d"}
              onAction={() => handleNudgeDays(1, true)}
            />
            {isTimeVertical ? (
              <>
                <Detail.Metadata.TagList.Item text="⌥↑ −30m" onAction={() => handleShiftMinutes(-30)} />
                <Detail.Metadata.TagList.Item text="⌥↓ +30m" onAction={() => handleShiftMinutes(30)} />
              </>
            ) : (
              <>
                <Detail.Metadata.TagList.Item text="⌥↑ −1wk" onAction={() => handleNudgeDays(-7, false)} />
                <Detail.Metadata.TagList.Item text="⌥↓ +1wk" onAction={() => handleNudgeDays(7, false)} />
              </>
            )}
            <Detail.Metadata.TagList.Item
              text={draft.isAllDay ? "⌘⇧A Timed" : "⌘⇧A All-Day"}
              onAction={handleToggleAllDay}
            />
            {canOpenDayView && (
              <Detail.Metadata.TagList.Item
                text="↵ Day View"
                color={hasConflict ? Color.Orange : Color.Green}
                onAction={() => push(dayViewTarget)}
              />
            )}
            <Detail.Metadata.TagList.Item text="⌘E Edit" color={Color.Blue} onAction={() => push(editFormTarget)} />
          </Detail.Metadata.TagList>
        </Detail.Metadata>
      }
      actions={
        <ActionPanel>
          <ActionPanel.Section title="Confirm">
            {canOpenDayView ? (
              <>
                <Action.Push title="Open Day View" icon={Icon.Clock} target={dayViewTarget} />
                <Action title={primarySaveTitle} icon={Icon.CheckCircle} onAction={() => void handleSave()} />
              </>
            ) : (
              <Action title={primarySaveTitle} icon={Icon.CheckCircle} onAction={() => void handleSave()} />
            )}
            {hasConflict && viz.conflicts.nextFreeStart && (
              <Action
                title={`Snap to Next Free Slot (${formatTimeShort(viz.conflicts.nextFreeStart)})`}
                icon={Icon.Clock}
                shortcut={{ modifiers: ["cmd"], key: "s" }}
                onAction={() => handleSnapToFreeSlot(viz.conflicts.nextFreeStart!)}
              />
            )}
            <Action.Push
              title="Edit All Details"
              icon={Icon.Pencil}
              shortcut={{ modifiers: ["cmd"], key: "e" }}
              target={editFormTarget}
            />
          </ActionPanel.Section>

          <ActionPanel.Section title="Adjust (Option + Arrows)">
            <Action
              title={prevAlt ? `Snap to Alternate Date (${prevAlt})` : "Move Earlier (−1 Day)"}
              icon={Icon.ArrowLeft}
              shortcut={{ modifiers: ["opt"], key: "arrowLeft" }}
              onAction={() => handleNudgeDays(-1, true)}
            />
            <Action
              title={nextAlt ? `Snap to Alternate Date (${nextAlt})` : "Move Later (+1 Day)"}
              icon={Icon.ArrowRight}
              shortcut={{ modifiers: ["opt"], key: "arrowRight" }}
              onAction={() => handleNudgeDays(1, true)}
            />
            {isTimeVertical ? (
              <>
                <Action
                  title="Shift Earlier (−30 Min)"
                  icon={Icon.ArrowUp}
                  shortcut={{ modifiers: ["opt"], key: "arrowUp" }}
                  onAction={() => handleShiftMinutes(-30)}
                />
                <Action
                  title="Shift Later (+30 Min)"
                  icon={Icon.ArrowDown}
                  shortcut={{ modifiers: ["opt"], key: "arrowDown" }}
                  onAction={() => handleShiftMinutes(30)}
                />
              </>
            ) : (
              <>
                <Action
                  title="Move Earlier (−1 Week)"
                  icon={Icon.ArrowUp}
                  shortcut={{ modifiers: ["opt"], key: "arrowUp" }}
                  onAction={() => handleNudgeDays(-7, false)}
                />
                <Action
                  title="Move Later (+1 Week)"
                  icon={Icon.ArrowDown}
                  shortcut={{ modifiers: ["opt"], key: "arrowDown" }}
                  onAction={() => handleNudgeDays(7, false)}
                />
              </>
            )}
          </ActionPanel.Section>

          <ActionPanel.Section title="Options">
            {!draft.isAllDay && (
              <ActionPanel.Submenu
                title="Change Duration"
                icon={Icon.Clock}
                shortcut={{ modifiers: ["cmd"], key: "d" }}
              >
                {QUICK_DURATIONS.map((d) => (
                  <Action
                    key={d.minutes}
                    title={d.label}
                    icon={currentDurationMinutes === d.minutes ? Icon.CheckCircle : Icon.Clock}
                    onAction={() => handleSetDurationMinutes(d.minutes)}
                  />
                ))}
              </ActionPanel.Submenu>
            )}
            <Action
              title={draft.isAllDay ? "Switch to Timed Event" : "Switch to All Day Event"}
              icon={Icon.Calendar}
              shortcut={{ modifiers: ["cmd", "shift"], key: "a" }}
              onAction={handleToggleAllDay}
            />
            {calendars.length > 0 && (
              <ActionPanel.Submenu title="Switch Calendar" icon={Icon.Tray} shortcut={{ modifiers: ["cmd"], key: "l" }}>
                {calendars.map((cal) => (
                  <Action
                    key={cal.id}
                    title={cal.source ? `${cal.title} (${cal.source})` : cal.title}
                    icon={{
                      source: cal.id === draft.calendarId ? Icon.CheckCircle : Icon.Dot,
                      tintColor: cal.color,
                    }}
                    onAction={async () => {
                      setDraft((prev) => ({ ...prev, calendarId: cal.id }));
                      try {
                        await saveDefaultCalendar(cal);
                      } catch (err) {
                        await showFailureToast(err, { title: "Failed to save default calendar" });
                      }
                    }}
                  />
                ))}
              </ActionPanel.Submenu>
            )}
            <ActionPanel.Submenu
              title="Change Alert"
              icon={Icon.Bell}
              shortcut={{ modifiers: ["cmd", "shift"], key: "l" }}
            >
              {alertOptions.map((opt) => (
                <Action
                  key={opt.value}
                  title={opt.title}
                  icon={opt.value === draft.alertValue ? Icon.CheckCircle : Icon.Bell}
                  onAction={() => setDraft((prev) => ({ ...prev, alertValue: opt.value }))}
                />
              ))}
            </ActionPanel.Submenu>
          </ActionPanel.Section>

          <ActionPanel.Section title="Prompt & Settings">
            {forceDayView && (
              <Action
                title="Back to Calendar View"
                icon={Icon.Calendar}
                shortcut={{ modifiers: ["cmd"], key: "b" }}
                onAction={pop}
              />
            )}
            {isRoot || forceDayView ? (
              <Action.Push
                title="Refine Prompt"
                icon={Icon.Message}
                shortcut={{ modifiers: ["cmd"], key: "r" }}
                target={refinePromptTarget}
              />
            ) : (
              <Action
                title="Refine Prompt"
                icon={Icon.Message}
                shortcut={{ modifiers: ["cmd"], key: "r" }}
                onAction={pop}
              />
            )}
            <Action
              title="Reparse Prompt"
              icon={Icon.ArrowClockwise}
              shortcut={{ modifiers: ["cmd", "shift"], key: "r" }}
              onAction={() => void handleReparse()}
            />
            <Action.Push
              title="Set Default Calendar"
              icon={Icon.Star}
              target={
                <DefaultCalendarPicker
                  onCalendarsLoaded={(loadedCalendars) => {
                    handleCalendarsSync(loadedCalendars, null, true);
                    if (canFetchSchedule) {
                      void revalidateSchedule();
                    }
                  }}
                  onSelected={(cal, loadedCalendars) => {
                    handleCalendarsSync(loadedCalendars, null, true);
                    if (cal) {
                      setDraft((prev) => ({ ...prev, calendarId: cal.id }));
                    }
                    if (canFetchSchedule) {
                      void revalidateSchedule();
                    }
                  }}
                />
              }
            />
            <Action
              title="Refresh Calendars & Schedule"
              icon={Icon.Calendar}
              shortcut={{ modifiers: ["cmd", "shift"], key: "c" }}
              onAction={() => void reloadCalendars(true)}
            />
            <Action
              title="Open Extension Preferences"
              icon={Icon.Gear}
              shortcut={{ modifiers: ["cmd", "shift"], key: "," }}
              onAction={openExtensionPreferences}
            />
          </ActionPanel.Section>
        </ActionPanel>
      }
    />
  );
}

// =========================================================================
// PUSHED ROUTE: PARSE WITH ANIMATION -> IN-PLACE CONFIRMATION
// =========================================================================
interface LiveCalendarState {
  calendars: CalendarInfo[];
  loaded: boolean;
  error: string | null;
  inFlight: Promise<CalendarInfo[]> | null;
}

interface ParseAndConfirmRouteProps {
  promptText: string;
  calendarStateRef: MutableRefObject<LiveCalendarState>;
  ensureCalendarsLoaded: () => Promise<void>;
  prefs: Preferences;
  modelLabel: string;
  saveLockRef: MutableRefObject<WorkflowSaveLock>;
  onCalendarsReloaded: (calendars: CalendarInfo[], error: string | null, loaded: boolean) => void;
  onPromptUpdated: (prompt: string) => void;
  onResetForNewEvent: () => void;
}

function ParseAndConfirmRoute({
  promptText,
  calendarStateRef,
  ensureCalendarsLoaded,
  prefs,
  modelLabel,
  saveLockRef,
  onCalendarsReloaded,
  onPromptUpdated,
  onResetForNewEvent,
}: ParseAndConfirmRouteProps) {
  const { pop } = useNavigation();
  const [resolvedResult, setResolvedResult] = useState<{
    draft: EventDraft;
    calendars: CalendarInfo[];
    calendarsLoaded: boolean;
    calendarError: string | null;
  } | null>(null);
  const hasResolvedRef = useRef<boolean>(false);
  const cancelledRef = useRef<boolean>(false);
  const activeAbortRef = useRef<AbortController | null>(null);
  const activeToastRef = useRef<Toast | null>(null);

  const latestPropsRef = useRef({ ensureCalendarsLoaded, modelLabel, pop, prefs });
  latestPropsRef.current = { ensureCalendarsLoaded, modelLabel, pop, prefs };

  useEffect(() => {
    if (hasResolvedRef.current) return;

    cancelledRef.current = false;
    const controller = new AbortController();
    activeAbortRef.current = controller;
    let cancelled = false;

    const isCancelled = () => cancelled || cancelledRef.current;

    async function run() {
      const {
        ensureCalendarsLoaded: activeEnsureCalendarsLoaded,
        modelLabel: activeModelLabel,
        pop: activePop,
        prefs: activePrefs,
      } = latestPropsRef.current;

      const toast = await showToast({
        style: Toast.Style.Animated,
        title: "Parsing event…",
        message: activeModelLabel,
      });
      if (isCancelled()) {
        void toast.hide();
        return;
      }
      activeToastRef.current = toast;

      try {
        if (!calendarStateRef.current.loaded) {
          await activeEnsureCalendarsLoaded();
          if (isCancelled()) {
            void toast.hide();
            activeToastRef.current = null;
            return;
          }
        }

        const activeCalendars = calendarStateRef.current.calendars;
        const parsed = await parseNaturalLanguageEvent(
          promptText,
          activePrefs,
          activeCalendars,
          new Date(),
          controller.signal,
        );
        if (isCancelled()) {
          return;
        }
        const draft = await buildDraftFromParsed(parsed, promptText, calendarStateRef.current.calendars);
        if (isCancelled()) {
          return;
        }
        toast.style = Toast.Style.Success;
        toast.title = "Ready to confirm";
        toast.message = formatParseReadyToastMessage(draft);
        activeToastRef.current = null;
        hasResolvedRef.current = true;
        setResolvedResult({
          draft,
          calendars: calendarStateRef.current.calendars,
          calendarsLoaded: calendarStateRef.current.loaded,
          calendarError: calendarStateRef.current.error,
        });
      } catch (err) {
        if (isCancelled()) {
          return;
        }
        const message = err instanceof Error ? err.message : String(err);
        toast.style = Toast.Style.Failure;
        toast.title = "Failed to parse event";
        toast.message = message;
        activeToastRef.current = null;
        if (message.toLowerCase().includes("api key")) {
          toast.primaryAction = {
            title: "Open Preferences",
            onAction: () => openExtensionPreferences(),
          };
        }
        activePop();
      }
    }

    void run();

    return () => {
      cancelled = true;
      controller.abort();
      void activeToastRef.current?.hide();
      activeToastRef.current = null;
    };
  }, [calendarStateRef, promptText]);

  if (resolvedResult) {
    return (
      <ConfirmEventView
        initialDraft={resolvedResult.draft}
        calendars={resolvedResult.calendars}
        calendarsLoaded={resolvedResult.calendarsLoaded}
        calendarError={resolvedResult.calendarError}
        prefs={prefs}
        modelLabel={modelLabel}
        isRoot={false}
        saveLockRef={saveLockRef}
        onCalendarsReloaded={onCalendarsReloaded}
        onPromptUpdated={onPromptUpdated}
        onAddAnother={() => {
          onResetForNewEvent();
          pop();
        }}
      />
    );
  }

  return (
    <ParsingEventView
      promptText={promptText}
      modelLabel={modelLabel}
      mode="parse"
      isRoot={false}
      cancelTitle="Edit Prompt"
      onCancel={() => {
        cancelledRef.current = true;
        activeAbortRef.current?.abort();
        void activeToastRef.current?.hide();
        activeToastRef.current = null;
        pop();
      }}
    />
  );
}

// =========================================================================
// ROOT COMPONENT: EVENT WORKFLOW ENTRY POINT
// =========================================================================
interface EventWorkflowProps {
  initialPrompt?: string;
  autoGrabSelection?: boolean;
}

export function EventWorkflow({ initialPrompt, autoGrabSelection = false }: EventWorkflowProps) {
  const { push } = useNavigation();
  const prefs = getPreferenceValues<Preferences>();
  const provider = prefs.provider ?? "openai";
  const modelLabel = `${provider} · ${getEffectiveModel(prefs)}`;

  const startsInBootstrapParse = Boolean(initialPrompt?.trim() || autoGrabSelection);
  const [rootMode, setRootMode] = useState<"prompt" | "loading" | "confirm">(
    startsInBootstrapParse ? "loading" : "prompt",
  );
  const [rootDraft, setRootDraft] = useState<EventDraft | null>(null);
  const [promptText, setPromptText] = useState<string>(initialPrompt?.trim() ?? "");
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [calendars, setCalendars] = useState<CalendarInfo[]>([]);
  const [calendarsLoaded, setCalendarsLoaded] = useState<boolean>(false);
  const [calendarError, setCalendarError] = useState<string | null>(null);

  const calendarStateRef = useRef<LiveCalendarState>({
    calendars: [],
    loaded: false,
    error: null,
    inFlight: null,
  });
  const parseRequestIdRef = useRef<number>(0);
  const activeAbortRef = useRef<AbortController | null>(null);
  const activeToastRef = useRef<Toast | null>(null);
  // Single workflow-wide save lock shared across Month, Day View, and Edit Details (P1 #7).
  const saveLockRef = useRef<WorkflowSaveLock>({ inFlight: false, committed: false });

  const syncCalendars = useCallback((loaded: CalendarInfo[], err: string | null, isLoaded: boolean) => {
    calendarStateRef.current.calendars = loaded;
    calendarStateRef.current.loaded = isLoaded;
    calendarStateRef.current.error = err;
    setCalendars(loaded);
    setCalendarsLoaded(isLoaded);
    setCalendarError(err);
  }, []);

  const reloadCalendars = useCallback(
    async (showSuccessToast = false): Promise<CalendarInfo[]> => {
      if (!showSuccessToast && calendarStateRef.current.inFlight) {
        return calendarStateRef.current.inFlight;
      }

      const runLoad = (async () => {
        try {
          const loaded = await listCalendars();
          syncCalendars(loaded, null, true);
          if (showSuccessToast) {
            await showToast({
              style: Toast.Style.Success,
              title: `Loaded ${loaded.length} ${loaded.length === 1 ? "calendar" : "calendars"}`,
            });
          }
          return loaded;
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          const isTimeout = err instanceof EventKitError && err.code === "PERMISSION_TIMEOUT";
          syncCalendars(calendarStateRef.current.calendars, msg, true);
          await showFailureToast(err, {
            title: isTimeout ? "Calendar permission timed out" : "Calendar access needed",
          });
          return calendarStateRef.current.calendars;
        }
      })();

      calendarStateRef.current.inFlight = runLoad;
      try {
        return await runLoad;
      } finally {
        if (calendarStateRef.current.inFlight === runLoad) {
          calendarStateRef.current.inFlight = null;
        }
      }
    },
    [syncCalendars],
  );

  const ensureCalendarsLoaded = useCallback(async (): Promise<void> => {
    if (calendarStateRef.current.loaded) return;
    if (calendarStateRef.current.inFlight) {
      await calendarStateRef.current.inFlight;
      return;
    }
    await reloadCalendars(false);
  }, [reloadCalendars]);

  const handleResetForNewEvent = useCallback(() => {
    parseRequestIdRef.current += 1;
    activeAbortRef.current?.abort();
    void activeToastRef.current?.hide();
    activeToastRef.current = null;
    saveLockRef.current = { inFlight: false, committed: false };
    setRootDraft(null);
    setPromptText("");
    setRootMode("prompt");
    setIsLoading(false);
  }, []);

  const parseAndOpenPreview = useCallback(
    async (textToParse: string, availableCalendars?: CalendarInfo[], renderAsRoot = false) => {
      const cleaned = textToParse.trim();
      if (!cleaned) {
        await showToast({
          style: Toast.Style.Failure,
          title: "Enter an event description first",
        });
        setRootMode("prompt");
        return;
      }

      // Reset workflow save lock when starting a new parse so follow-up events can be saved.
      saveLockRef.current = { inFlight: false, committed: false };
      setPromptText(cleaned);

      if (!renderAsRoot) {
        push(
          <ParseAndConfirmRoute
            promptText={cleaned}
            calendarStateRef={calendarStateRef}
            ensureCalendarsLoaded={ensureCalendarsLoaded}
            prefs={prefs}
            modelLabel={modelLabel}
            saveLockRef={saveLockRef}
            onCalendarsReloaded={syncCalendars}
            onPromptUpdated={setPromptText}
            onResetForNewEvent={handleResetForNewEvent}
          />,
        );
        return;
      }

      activeAbortRef.current?.abort();
      const controller = new AbortController();
      activeAbortRef.current = controller;
      const reqId = ++parseRequestIdRef.current;

      setIsLoading(true);
      const toast = await showToast({
        style: Toast.Style.Animated,
        title: "Parsing event…",
        message: modelLabel,
      });
      activeToastRef.current = toast;

      try {
        if (!availableCalendars && !calendarStateRef.current.loaded) {
          await ensureCalendarsLoaded();
          if (reqId !== parseRequestIdRef.current || controller.signal.aborted) {
            return;
          }
        }
        const cals = availableCalendars ?? calendarStateRef.current.calendars;
        const parsed = await parseNaturalLanguageEvent(cleaned, prefs, cals, new Date(), controller.signal);

        if (reqId !== parseRequestIdRef.current || controller.signal.aborted) {
          return;
        }

        const draft = await buildDraftFromParsed(parsed, cleaned, cals);
        // Re-check cancellation after async default-calendar lookup before committing/navigating (P2 #17).
        if (reqId !== parseRequestIdRef.current || controller.signal.aborted) {
          return;
        }

        toast.style = Toast.Style.Success;
        toast.title = "Ready to confirm";
        toast.message = formatParseReadyToastMessage(draft);
        activeToastRef.current = null;

        setRootDraft(draft);
        setRootMode("confirm");
      } catch (err) {
        if (reqId !== parseRequestIdRef.current || controller.signal.aborted) {
          return;
        }

        const message = err instanceof Error ? err.message : String(err);
        toast.style = Toast.Style.Failure;
        toast.title = "Failed to parse event";
        toast.message = message;
        activeToastRef.current = null;
        if (message.toLowerCase().includes("api key")) {
          toast.primaryAction = {
            title: "Open Preferences",
            onAction: () => openExtensionPreferences(),
          };
        }
        setRootMode("prompt");
      } finally {
        if (reqId === parseRequestIdRef.current) {
          setIsLoading(false);
        }
      }
    },
    [ensureCalendarsLoaded, handleResetForNewEvent, modelLabel, prefs, push, syncCalendars],
  );

  const reloadCalendarsRef = useRef(reloadCalendars);
  reloadCalendarsRef.current = reloadCalendars;
  const parseAndOpenPreviewRef = useRef(parseAndOpenPreview);
  parseAndOpenPreviewRef.current = parseAndOpenPreview;

  useEffect(() => {
    // Single mount/unmount bootstrap effect so React StrictMode double-invocation cleanly cancels
    // pass 1 and restarts pass 2 instead of leaving rootMode stuck in "loading".
    let cancelled = false;
    const bootstrapController = new AbortController();
    activeAbortRef.current = bootstrapController;
    const bootstrapReqId = ++parseRequestIdRef.current;

    const isCancelled = () =>
      cancelled || bootstrapReqId !== parseRequestIdRef.current || bootstrapController.signal.aborted;

    async function bootstrap() {
      setIsLoading(true);
      const loadedCalendars = await reloadCalendarsRef.current(false);
      if (isCancelled()) return;

      if (initialPrompt?.trim()) {
        await parseAndOpenPreviewRef.current(initialPrompt.trim(), loadedCalendars, true);
        return;
      }

      if (autoGrabSelection) {
        let selectedText = "";
        try {
          selectedText = (await getSelectedText()).trim();
        } catch {
          // Selection read failed or nothing selected
        }
        if (isCancelled()) return;

        if (selectedText) {
          await parseAndOpenPreviewRef.current(selectedText, loadedCalendars, true);
          return;
        }

        // Privacy safeguard: never auto-upload clipboard contents to an external LLM.
        let clipText = "";
        try {
          clipText = ((await Clipboard.readText()) ?? "").trim();
        } catch {
          // Clipboard empty or unreadable
        }
        if (isCancelled()) return;

        if (clipText) {
          setPromptText(clipText);
        }
        setRootMode("prompt");
        setIsLoading(false);
        await showToast({
          style: Toast.Style.Animated,
          title: clipText ? "No text selected — clipboard loaded" : "No text selected",
          message: clipText
            ? "Review the text below and press ⌘↵ to parse."
            : "Type or paste your event details below.",
        });
        return;
      }

      setIsLoading(false);
    }

    void bootstrap();

    return () => {
      cancelled = true;
      parseRequestIdRef.current += 1;
      activeAbortRef.current?.abort();
      void activeToastRef.current?.hide();
      activeToastRef.current = null;
    };
  }, [autoGrabSelection, initialPrompt]);

  const handleLoadClipboard = async () => {
    const clip = ((await Clipboard.readText()) ?? "").trim();
    if (!clip) {
      await showToast({ style: Toast.Style.Failure, title: "Clipboard is empty" });
      return;
    }
    await parseAndOpenPreview(clip);
  };

  const handleLoadSelection = async () => {
    try {
      const sel = (await getSelectedText()).trim();
      if (!sel) {
        await showToast({ style: Toast.Style.Failure, title: "No text selected" });
        return;
      }
      await parseAndOpenPreview(sel);
    } catch (err) {
      await showFailureToast(err, { title: "Could not read selected text" });
    }
  };

  if (rootMode === "confirm" && rootDraft) {
    return (
      <ConfirmEventView
        initialDraft={rootDraft}
        calendars={calendars}
        calendarsLoaded={calendarsLoaded}
        calendarError={calendarError}
        prefs={prefs}
        modelLabel={modelLabel}
        isRoot={true}
        saveLockRef={saveLockRef}
        onCalendarsReloaded={syncCalendars}
        onPromptUpdated={setPromptText}
        onAddAnother={handleResetForNewEvent}
      />
    );
  }

  if (rootMode === "loading") {
    return (
      <ParsingEventView
        promptText={promptText}
        modelLabel={modelLabel}
        mode={autoGrabSelection && !promptText.trim() ? "selection" : "parse"}
        isRoot={true}
        cancelTitle="Edit Prompt"
        onCancel={() => {
          parseRequestIdRef.current += 1;
          activeAbortRef.current?.abort();
          void activeToastRef.current?.hide();
          activeToastRef.current = null;
          setRootMode("prompt");
          setIsLoading(false);
        }}
      />
    );
  }

  return (
    <Form
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Parse with AI"
            icon={Icon.Stars}
            onSubmit={() => void parseAndOpenPreview(promptText)}
          />
          <Action
            title="Paste & Parse Clipboard"
            icon={Icon.Clipboard}
            shortcut={{ modifiers: ["cmd", "shift"], key: "v" }}
            onAction={() => void handleLoadClipboard()}
          />
          <Action
            title="Parse Selected Text"
            icon={Icon.Text}
            shortcut={{ modifiers: ["cmd", "shift"], key: "s" }}
            onAction={() => void handleLoadSelection()}
          />
          <Action.Push
            title="Set Default Calendar"
            icon={Icon.Star}
            target={
              <DefaultCalendarPicker
                onCalendarsLoaded={(loadedCalendars) => syncCalendars(loadedCalendars, null, true)}
                onSelected={(_cal, loadedCalendars) => syncCalendars(loadedCalendars, null, true)}
              />
            }
          />
          <Action
            title="Retry Calendar Access"
            icon={Icon.ArrowClockwise}
            shortcut={{ modifiers: ["cmd", "shift"], key: "c" }}
            onAction={() => void reloadCalendars(true)}
          />
          <Action
            title="Open Extension Preferences"
            icon={Icon.Gear}
            shortcut={{ modifiers: ["cmd", "shift"], key: "," }}
            onAction={openExtensionPreferences}
          />
        </ActionPanel>
      }
    >
      <Form.TextArea
        id="prompt"
        title="Natural Language"
        placeholder="e.g. Dinner with Sam next Thursday 7pm at Nopa remind me 30m before — or paste an email / Slack message"
        value={promptText}
        onChange={setPromptText}
        autoFocus
      />
      <Form.Description
        title="Model"
        text={`${modelLabel} · Writes to macOS Calendar (two-way synced with Google Calendar)`}
      />
      {calendarError && <Form.Description title="Calendar Status" text={`${calendarError} (Press ⌘⇧C to retry.)`} />}
    </Form>
  );
}
