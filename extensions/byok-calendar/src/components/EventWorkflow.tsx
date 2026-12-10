import {
  Action,
  ActionPanel,
  Clipboard,
  Color,
  Detail,
  environment,
  Form,
  getPreferenceValues,
  getSelectedText,
  Icon,
  openExtensionPreferences,
  popToRoot,
  showHUD,
  showToast,
  Toast,
} from "@raycast/api";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  formatEventSummary,
  formatLocalDateOnly,
  formatLocalISO,
  parseDateInput,
  resolveCalendarSelection,
} from "../date-utils";
import { createCalendarEvent, EventKitError, listCalendarEvents, listCalendars } from "../eventkit";
import { getEffectiveModel, parseNaturalLanguageEvent } from "../llm";
import { CalendarInfo, ExistingCalendarEvent, ExtensionPreferences, ParsedEvent } from "../types";
import { computeContextWindow, computeStableTimeAxis, renderEventVisualization, TimeAxisWindow } from "../viz";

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

function shiftDatePreservingTime(date: Date, deltaDays: number): Date {
  return new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate() + deltaDays,
    date.getHours(),
    date.getMinutes(),
    date.getSeconds(),
    0,
  );
}

function shiftMonthPreservingTime(date: Date, deltaMonths: number): Date {
  const firstOfTarget = new Date(date.getFullYear(), date.getMonth() + deltaMonths, 1);
  const maxDay = new Date(firstOfTarget.getFullYear(), firstOfTarget.getMonth() + 1, 0).getDate();
  return new Date(
    firstOfTarget.getFullYear(),
    firstOfTarget.getMonth(),
    Math.min(date.getDate(), maxDay),
    date.getHours(),
    date.getMinutes(),
    date.getSeconds(),
    0,
  );
}

interface EventWorkflowProps {
  initialPrompt?: string;
  autoGrabSelection?: boolean;
}

export function EventWorkflow({ initialPrompt, autoGrabSelection = false }: EventWorkflowProps) {
  const prefs = getPreferenceValues<ExtensionPreferences>();
  const modelLabel = `${prefs.provider} · ${getEffectiveModel(prefs)}`;

  const [phase, setPhase] = useState<"prompt" | "confirm" | "edit">(
    initialPrompt?.trim() || autoGrabSelection ? "confirm" : "prompt",
  );
  const [hasParsedEvent, setHasParsedEvent] = useState<boolean>(false);
  const [promptText, setPromptText] = useState<string>(initialPrompt?.trim() ?? "");
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [calendars, setCalendars] = useState<CalendarInfo[]>([]);
  const [calendarError, setCalendarError] = useState<string | null>(null);
  const [existingEvents, setExistingEvents] = useState<ExistingCalendarEvent[]>([]);

  // Event state (shared between zero-input visual confirmation and full edit form)
  const [title, setTitle] = useState<string>("");
  const [calendarId, setCalendarId] = useState<string>("");
  const [isAllDay, setIsAllDay] = useState<boolean>(false);
  const [startDate, setStartDate] = useState<Date>(new Date());
  const [endDate, setEndDate] = useState<Date>(new Date(Date.now() + 60 * 60_000));
  const [location, setLocation] = useState<string>("");
  const [alertValue, setAlertValue] = useState<string>(prefs.defaultAlertMinutes || "none");
  const [url, setUrl] = useState<string>("");
  const [notes, setNotes] = useState<string>("");
  const [sourceTimezone, setSourceTimezone] = useState<string | null>(null);
  const [sourceTimeSummary, setSourceTimeSummary] = useState<string | null>(null);
  const [alternateDates, setAlternateDates] = useState<string[]>([]);

  const calendarsRef = useRef<CalendarInfo[]>([]);
  const timeAxisRef = useRef<TimeAxisWindow | null>(null);
  const didBootstrapRef = useRef<boolean>(false);
  const isSavingRef = useRef<boolean>(false);
  const isParsingRef = useRef<boolean>(false);
  const parseRequestIdRef = useRef<number>(0);
  const contextRequestIdRef = useRef<number>(0);
  const activeAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      activeAbortRef.current?.abort();
    };
  }, []);

  const selectedCalendar = useMemo(() => calendars.find((c) => c.id === calendarId) ?? null, [calendars, calendarId]);

  const alertOptions = useMemo(() => {
    if (alertValue === "none" || STANDARD_ALERTS.some((a) => a.value === alertValue)) {
      return STANDARD_ALERTS;
    }
    const mins = Number(alertValue);
    if (!Number.isFinite(mins) || mins < 0) return STANDARD_ALERTS;
    return [...STANDARD_ALERTS, { value: String(mins), title: formatCustomAlertLabel(mins) }];
  }, [alertValue]);

  // Fetch nearby EventKit events for schedule context & conflict detection whenever the viz window changes
  const contextWindow = useMemo(
    () => (hasParsedEvent ? computeContextWindow(startDate, endDate, isAllDay) : null),
    [hasParsedEvent, startDate, endDate, isAllDay],
  );
  const contextWindowKey = contextWindow ? `${contextWindow.windowStart}|${contextWindow.windowEnd}` : "";

  useEffect(() => {
    if (!hasParsedEvent || !contextWindow || calendarError || calendars.length === 0) {
      return;
    }
    const reqId = ++contextRequestIdRef.current;
    let cancelled = false;

    void listCalendarEvents(contextWindow.windowStart, contextWindow.windowEnd)
      .then((events) => {
        if (!cancelled && reqId === contextRequestIdRef.current) {
          setExistingEvents(events);
        }
      })
      .catch(() => {
        // Schedule context is best-effort; never block confirmation if read fails
        if (!cancelled && reqId === contextRequestIdRef.current) {
          setExistingEvents([]);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [hasParsedEvent, contextWindowKey, calendarError, calendars.length]);

  const reloadCalendars = useCallback(
    async (showSuccessToast = false): Promise<CalendarInfo[]> => {
      try {
        const loaded = await listCalendars();
        calendarsRef.current = loaded;
        setCalendars(loaded);
        setCalendarError(null);

        setCalendarId((currentId) => {
          if (currentId && loaded.some((c) => c.id === currentId)) {
            return currentId;
          }
          const resolved = resolveCalendarSelection(loaded, null, prefs.defaultCalendar);
          return resolved.calendarId ?? "";
        });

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
        setCalendarError(msg);
        await showToast({
          style: Toast.Style.Failure,
          title: isTimeout ? "Calendar permission timed out" : "Calendar access needed",
          message: msg,
        });
        return calendarsRef.current;
      }
    },
    [prefs.defaultCalendar],
  );

  const applyParsedEvent = useCallback(
    async (parsed: ParsedEvent, availableCalendars: CalendarInfo[]) => {
      const parsedStart = parseDateInput(parsed.startDate, parsed.isAllDay);
      const parsedEnd = parseDateInput(parsed.endDate, parsed.isAllDay);
      setTitle(parsed.title);
      setIsAllDay(parsed.isAllDay);
      setStartDate(parsedStart);
      setEndDate(parsedEnd);
      timeAxisRef.current = parsed.isAllDay ? null : computeStableTimeAxis(parsedStart, parsedEnd, null, 8);
      setLocation(parsed.location);
      setNotes(parsed.notes);
      setUrl(parsed.url);
      setAlertValue(parsed.alertMinutes !== null ? String(parsed.alertMinutes) : "none");
      setSourceTimezone(parsed.sourceTimezone ?? null);
      setSourceTimeSummary(parsed.sourceTimeSummary ?? null);
      setAlternateDates(parsed.alternateDates ?? []);

      const selection = resolveCalendarSelection(availableCalendars, parsed.suggestedCalendar, prefs.defaultCalendar);
      if (selection.calendarId) {
        setCalendarId(selection.calendarId);
      } else if (selection.ambiguousMatches && selection.ambiguousMatches.length > 0) {
        setCalendarId("");
        const names = selection.ambiguousMatches.map((c) => `${c.title} (${c.source})`).join(", ");
        await showToast({
          style: Toast.Style.Animated,
          title: "Multiple calendars matched",
          message: `Press ⌘L to pick one: ${names}`,
        });
      }
      setHasParsedEvent(true);
      setPhase("confirm");
    },
    [prefs.defaultCalendar],
  );

  const runParse = useCallback(
    async (textToParse: string, availableCalendars?: CalendarInfo[]) => {
      const cleaned = textToParse.trim();
      if (!cleaned) {
        await showToast({
          style: Toast.Style.Failure,
          title: "Enter an event description first",
        });
        setPhase("prompt");
        return;
      }

      activeAbortRef.current?.abort();
      const controller = new AbortController();
      activeAbortRef.current = controller;
      const reqId = ++parseRequestIdRef.current;

      setPromptText(cleaned);
      isParsingRef.current = true;
      setIsLoading(true);
      const toast = await showToast({
        style: Toast.Style.Animated,
        title: "Parsing event…",
        message: modelLabel,
      });

      try {
        const cals = availableCalendars ?? calendarsRef.current;
        const parsed = await parseNaturalLanguageEvent(cleaned, prefs, cals, new Date(), controller.signal);

        if (reqId !== parseRequestIdRef.current || controller.signal.aborted) {
          return;
        }

        await applyParsedEvent(parsed, cals);
        toast.style = Toast.Style.Success;
        toast.title = "Ready to confirm";
        toast.message = "↵ Save · ⌥Arrows Move · ⌘Arrows Jump · ⌘E Edit";
      } catch (err) {
        if (reqId !== parseRequestIdRef.current || controller.signal.aborted) {
          return;
        }

        const message = err instanceof Error ? err.message : String(err);
        toast.style = Toast.Style.Failure;
        toast.title = "Failed to parse event";
        toast.message = message;
        if (message.toLowerCase().includes("api key")) {
          toast.primaryAction = {
            title: "Open Preferences",
            onAction: () => openExtensionPreferences(),
          };
        }
        setPhase("prompt");
      } finally {
        if (reqId === parseRequestIdRef.current) {
          isParsingRef.current = false;
          setIsLoading(false);
        }
      }
    },
    [applyParsedEvent, modelLabel, prefs],
  );

  useEffect(() => {
    if (didBootstrapRef.current) return;
    didBootstrapRef.current = true;

    async function bootstrap() {
      setIsLoading(true);
      const loadedCalendars = await reloadCalendars(false);

      if (initialPrompt?.trim()) {
        await runParse(initialPrompt.trim(), loadedCalendars);
        return;
      }

      if (autoGrabSelection) {
        let selectedText = "";
        try {
          selectedText = (await getSelectedText()).trim();
        } catch {
          // Selection read failed or nothing selected
        }

        if (selectedText) {
          await runParse(selectedText, loadedCalendars);
          return;
        }

        // Privacy safeguard: never auto-upload clipboard contents to an external LLM.
        let clipText = "";
        try {
          clipText = ((await Clipboard.readText()) ?? "").trim();
        } catch {
          // Clipboard empty or unreadable
        }

        if (clipText) {
          setPromptText(clipText);
        }
        setPhase("prompt");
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
  }, [autoGrabSelection, initialPrompt, reloadCalendars, runParse]);

  // Live confirmation adjustments (zero forms needed!)
  const handleSnapToDateKey = useCallback(
    (targetDateKey: string) => {
      const targetDay = parseDateInput(targetDateKey, true);
      const currentStartDay = parseDateInput(formatLocalDateOnly(startDate), true);
      const deltaDays = Math.round((targetDay.getTime() - currentStartDay.getTime()) / 86_400_000);
      if (deltaDays === 0) return;

      const prevKey = formatLocalDateOnly(startDate);
      setStartDate((prev) => shiftDatePreservingTime(prev, deltaDays));
      setEndDate((prev) => shiftDatePreservingTime(prev, deltaDays));
      setAlternateDates((prev) => {
        const next = prev.filter((k) => k !== targetDateKey);
        if (!next.includes(prevKey)) next.push(prevKey);
        return next.sort();
      });
    },
    [startDate],
  );

  const handleNudgeDays = useCallback(
    (deltaDays: number) => {
      // If ambiguous alternate dates exist in this direction, snap directly to the alternate date!
      if (alternateDates.length > 0) {
        const currentKey = formatLocalDateOnly(startDate);
        const candidates =
          deltaDays < 0
            ? alternateDates.filter((k) => k < currentKey).sort()
            : alternateDates.filter((k) => k > currentKey).sort();
        const picked = deltaDays < 0 ? candidates[candidates.length - 1] : candidates[0];
        if (picked) {
          handleSnapToDateKey(picked);
          return;
        }
      }

      setStartDate((prev) => shiftDatePreservingTime(prev, deltaDays));
      setEndDate((prev) => shiftDatePreservingTime(prev, deltaDays));
      setAlternateDates([]);
    },
    [alternateDates, handleSnapToDateKey, startDate],
  );

  const handleShiftMinutes = useCallback(
    (deltaMinutes: number) => {
      if (isAllDay) return;
      const deltaMs = deltaMinutes * 60_000;
      setStartDate((prev) => new Date(prev.getTime() + deltaMs));
      setEndDate((prev) => new Date(prev.getTime() + deltaMs));
      setSourceTimezone(null);
      setSourceTimeSummary(null);
    },
    [isAllDay],
  );

  const handleNudgeMonths = useCallback(
    (deltaMonths: number) => {
      const nextStart = shiftMonthPreservingTime(startDate, deltaMonths);
      if (isAllDay) {
        const startDay = parseDateInput(formatLocalDateOnly(startDate), true);
        const endDay = parseDateInput(formatLocalDateOnly(endDate), true);
        const span = Math.max(0, Math.round((endDay.getTime() - startDay.getTime()) / 86_400_000));
        setStartDate(nextStart);
        setEndDate(shiftDatePreservingTime(nextStart, span));
      } else {
        const durationMs = Math.max(15 * 60_000, endDate.getTime() - startDate.getTime());
        setStartDate(nextStart);
        setEndDate(new Date(nextStart.getTime() + durationMs));
      }
      setAlternateDates([]);
    },
    [endDate, isAllDay, startDate],
  );

  const handleAdjustSpanDays = useCallback(
    (deltaDays: number) => {
      const startDay = parseDateInput(formatLocalDateOnly(startDate), true);
      const endDay = parseDateInput(formatLocalDateOnly(endDate), true);
      const currentSpan = Math.max(1, Math.round((endDay.getTime() - startDay.getTime()) / 86_400_000) + 1);
      const nextSpan = Math.max(1, currentSpan + deltaDays);

      if (nextSpan > 1 && !isAllDay) {
        setIsAllDay(true);
        setStartDate(startDay);
        setEndDate(shiftDatePreservingTime(startDay, nextSpan - 1));
        setSourceTimezone(null);
        setSourceTimeSummary(null);
      } else {
        setEndDate(shiftDatePreservingTime(startDay, nextSpan - 1));
      }
      setAlternateDates([]);
    },
    [endDate, isAllDay, startDate],
  );

  const handleAdjustDurationMinutes = useCallback(
    (deltaMinutes: number) => {
      if (isAllDay) return;
      const currentDur = Math.max(15, Math.round((endDate.getTime() - startDate.getTime()) / 60_000));
      const nextDur = Math.max(15, Math.min(720, currentDur + deltaMinutes));
      setEndDate(new Date(startDate.getTime() + nextDur * 60_000));
    },
    [endDate, isAllDay, startDate],
  );

  const handleSetDurationMinutes = useCallback(
    (minutes: number) => {
      if (isAllDay) return;
      setEndDate(new Date(startDate.getTime() + minutes * 60_000));
    },
    [isAllDay, startDate],
  );

  const handleToggleAllDay = useCallback(() => {
    setIsAllDay((prev) => {
      const next = !prev;
      if (next) {
        const sDay = parseDateInput(formatLocalDateOnly(startDate), true);
        const eDay = parseDateInput(formatLocalDateOnly(endDate), true);
        setStartDate(sDay);
        setEndDate(eDay < sDay ? sDay : eDay);
        setSourceTimezone(null);
        setSourceTimeSummary(null);
      } else {
        const defaultDur = Math.max(15, Number.parseInt(prefs.defaultDurationMinutes || "60", 10) || 60);
        const timedStart = new Date(startDate.getFullYear(), startDate.getMonth(), startDate.getDate(), 9, 0, 0, 0);
        setStartDate(timedStart);
        setEndDate(new Date(timedStart.getTime() + defaultDur * 60_000));
      }
      return next;
    });
  }, [endDate, prefs.defaultDurationMinutes, startDate]);

  const handleSnapToFreeSlot = useCallback(
    (freeStart: Date) => {
      const durationMs = Math.max(15 * 60_000, endDate.getTime() - startDate.getTime());
      setStartDate(freeStart);
      setEndDate(new Date(freeStart.getTime() + durationMs));
      setSourceTimezone(null);
      setSourceTimeSummary(null);
      void showToast({
        style: Toast.Style.Success,
        title: `Moved to ${formatTimeShort(freeStart)}`,
      });
    },
    [endDate, startDate],
  );

  const handleSave = async () => {
    if (isSavingRef.current || isParsingRef.current) {
      return;
    }

    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Title is required",
      });
      return;
    }

    if (calendars.length === 0) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Calendar access unavailable",
        message: calendarError ?? "Press ⌘⇧C to retry loading calendars.",
      });
      return;
    }

    if (!calendarId) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Select a calendar first",
        message: "Press ⌘L to pick a calendar or ⌘E to edit details.",
      });
      return;
    }

    const safeStart = startDate ?? new Date();
    const safeEnd = endDate ?? new Date(safeStart.getTime() + 60 * 60_000);
    if (!isAllDay && safeEnd.getTime() <= safeStart.getTime()) {
      await showToast({
        style: Toast.Style.Failure,
        title: "End time must be after start time",
      });
      return;
    }
    if (isAllDay && formatLocalDateOnly(safeEnd) < formatLocalDateOnly(safeStart)) {
      await showToast({
        style: Toast.Style.Failure,
        title: "End date cannot be before start date",
      });
      return;
    }

    isSavingRef.current = true;
    setIsLoading(true);
    const toast = await showToast({
      style: Toast.Style.Animated,
      title: "Saving event…",
    });

    let created;
    try {
      const alertMinutes = alertValue !== "none" && Number.isFinite(Number(alertValue)) ? [Number(alertValue)] : [];

      created = await createCalendarEvent({
        calendarId,
        title: trimmedTitle,
        startDate: isAllDay ? formatLocalDateOnly(safeStart) : formatLocalISO(safeStart),
        endDate: isAllDay ? formatLocalDateOnly(safeEnd) : formatLocalISO(safeEnd),
        isAllDay,
        location: location.trim() || undefined,
        notes: notes.trim() || undefined,
        url: url.trim() || undefined,
        alertMinutes,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      toast.style = Toast.Style.Failure;
      toast.title = "Failed to save event";
      toast.message = message;
      if (err instanceof EventKitError && err.code === "CALENDAR_NOT_FOUND") {
        void reloadCalendars(false);
      }
      isSavingRef.current = false;
      setIsLoading(false);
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
      await popToRoot();
    } catch {
      // Ignore post-save UI cleanup failures
    } finally {
      isSavingRef.current = false;
      setIsLoading(false);
    }
  };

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
    } catch {
      await showToast({ style: Toast.Style.Failure, title: "Could not read selected text" });
    }
  };

  const viz = useMemo(() => {
    if (!hasParsedEvent) return null;
    const stableAxis = isAllDay ? null : computeStableTimeAxis(startDate, endDate, timeAxisRef.current, 8);
    if (!isAllDay) {
      timeAxisRef.current = stableAxis;
    }
    return renderEventVisualization({
      title: title || "Untitled Event",
      startDate,
      endDate,
      isAllDay,
      calendarTitle: selectedCalendar?.title,
      calendarColor: selectedCalendar?.color,
      location,
      sourceTimezone,
      sourceTimeSummary,
      alternateDates,
      existingEvents,
      appearance: environment.appearance,
      timeAxis: stableAxis,
    });
  }, [
    hasParsedEvent,
    title,
    startDate,
    endDate,
    isAllDay,
    selectedCalendar?.title,
    selectedCalendar?.color,
    location,
    sourceTimezone,
    sourceTimeSummary,
    alternateDates,
    existingEvents,
  ]);

  // =========================================================================
  // PHASE 1: NATURAL-LANGUAGE PROMPT
  // =========================================================================
  if (phase === "prompt") {
    return (
      <Form
        isLoading={isLoading}
        navigationTitle={`Parse Event (${modelLabel})`}
        actions={
          <ActionPanel>
            <Action.SubmitForm title="Parse with AI" icon={Icon.Stars} onSubmit={() => void runParse(promptText)} />
            {hasParsedEvent && (
              <Action
                title="Back to Visual Preview"
                icon={Icon.Eye}
                shortcut={{ modifiers: ["cmd"], key: "b" }}
                onAction={() => setPhase("confirm")}
              />
            )}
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

  // =========================================================================
  // PHASE 2 (DEFAULT): ZERO-INPUT VISUAL CONFIRMATION + INSTANT ADJUSTMENTS
  // =========================================================================
  if (phase === "confirm") {
    if (!hasParsedEvent || !viz) {
      return (
        <Detail
          isLoading={true}
          navigationTitle={`Parsing (${modelLabel})`}
          markdown={`### Parsing event…\n\n> ${promptText || "Reading selected text…"}`}
          actions={
            <ActionPanel>
              <Action
                title="Edit Prompt"
                icon={Icon.Pencil}
                shortcut={{ modifiers: ["cmd"], key: "r" }}
                onAction={() => {
                  activeAbortRef.current?.abort();
                  setPhase("prompt");
                }}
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

    const summaryText = formatEventSummary(startDate, endDate, isAllDay);
    const hasConflict = viz.conflicts.overlappingTimed.length > 0;
    const primarySaveTitle = isLoading
      ? "Saving…"
      : hasConflict
        ? `Save Anyway (${selectedCalendar?.title ?? "Calendar"})`
        : selectedCalendar
          ? `Add to ${selectedCalendar.title}`
          : "Save Event";

    const currentKey = formatLocalDateOnly(startDate);
    const prevAlt = alternateDates
      .filter((k) => k < currentKey)
      .sort()
      .pop();
    const nextAlt = alternateDates.filter((k) => k > currentKey).sort()[0];
    const spanDays = Math.max(
      1,
      Math.round(
        (parseDateInput(formatLocalDateOnly(endDate), true).getTime() -
          parseDateInput(formatLocalDateOnly(startDate), true).getTime()) /
          86_400_000,
      ) + 1,
    );
    const isTimeVertical =
      !isAllDay &&
      (viz.kind === "same-day" ||
        viz.kind === "week-timed" ||
        viz.kind === "conflict" ||
        viz.kind === "timezone" ||
        viz.kind === "overnight");

    const markdownParts = [`![Calendar preview](${viz.dataUri})`];
    if (calendarError) {
      markdownParts.push(`\n> **Calendar access needed:** ${calendarError} Press \`⌘⇧C\` to retry.`);
    }

    return (
      <Detail
        isLoading={isLoading}
        navigationTitle={`Confirm · ${viz.label}`}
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
                          const idx = calendars.findIndex((c) => c.id === calendarId);
                          const next = calendars[(idx + 1) % calendars.length];
                          if (next) setCalendarId(next.id);
                        }
                      : undefined
                  }
                />
              ) : (
                <Detail.Metadata.TagList.Item
                  text="Pick Calendar (⌘L)"
                  color={Color.Orange}
                  onAction={() => setPhase("edit")}
                />
              )}
            </Detail.Metadata.TagList>

            <Detail.Metadata.TagList title="Schedule">
              {hasConflict ? (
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

            {sourceTimezone && sourceTimeSummary && (
              <Detail.Metadata.Label title={`Original (${sourceTimezone})`} text={sourceTimeSummary} />
            )}

            {(location.trim() || alertValue !== "none" || url.trim() || notes.trim()) && <Detail.Metadata.Separator />}

            {location.trim() && <Detail.Metadata.Label title="Location" text={location.trim()} />}
            {alertValue !== "none" && <Detail.Metadata.Label title="Alert" text={formatAlertDisplay(alertValue)} />}
            {url.trim() &&
              (isSafeHttpUrl(url.trim()) ? (
                <Detail.Metadata.Link title="Link" target={url.trim()} text={url.trim()} />
              ) : (
                <Detail.Metadata.Label title="Link" text={url.trim()} />
              ))}
            {notes.trim() && <Detail.Metadata.Label title="Notes" text={notes.trim()} />}

            <Detail.Metadata.Separator />
            <Detail.Metadata.TagList title="Quick Adjust">
              <Detail.Metadata.TagList.Item
                text={prevAlt ? `⌥← ${prevAlt.slice(5)}` : "⌥← −1d"}
                onAction={() => handleNudgeDays(-1)}
              />
              <Detail.Metadata.TagList.Item
                text={nextAlt ? `⌥→ ${nextAlt.slice(5)}` : "⌥→ +1d"}
                onAction={() => handleNudgeDays(1)}
              />
              {isTimeVertical ? (
                <>
                  <Detail.Metadata.TagList.Item text="⌥↑ −30m" onAction={() => handleShiftMinutes(-30)} />
                  <Detail.Metadata.TagList.Item text="⌥↓ +30m" onAction={() => handleShiftMinutes(30)} />
                  <Detail.Metadata.TagList.Item text="⌘↑ −1wk" onAction={() => handleNudgeDays(-7)} />
                  <Detail.Metadata.TagList.Item text="⌘↓ +1wk" onAction={() => handleNudgeDays(7)} />
                </>
              ) : (
                <>
                  <Detail.Metadata.TagList.Item text="⌥↑ −1wk" onAction={() => handleNudgeDays(-7)} />
                  <Detail.Metadata.TagList.Item text="⌥↓ +1wk" onAction={() => handleNudgeDays(7)} />
                  <Detail.Metadata.TagList.Item text="⌘← −1mo" onAction={() => handleNudgeMonths(-1)} />
                  <Detail.Metadata.TagList.Item text="⌘→ +1mo" onAction={() => handleNudgeMonths(1)} />
                  <Detail.Metadata.TagList.Item text="⌘↑ −3mo" onAction={() => handleNudgeMonths(-3)} />
                  <Detail.Metadata.TagList.Item text="⌘↓ +3mo" onAction={() => handleNudgeMonths(3)} />
                </>
              )}
              <Detail.Metadata.TagList.Item text="⌘⇧→ +1d Span" onAction={() => handleAdjustSpanDays(1)} />
              {spanDays > 1 && (
                <Detail.Metadata.TagList.Item text="⌘⇧← −1d Span" onAction={() => handleAdjustSpanDays(-1)} />
              )}
              <Detail.Metadata.TagList.Item
                text={isAllDay ? "⌘⇧A Timed" : "⌘⇧A All-Day"}
                onAction={handleToggleAllDay}
              />
              <Detail.Metadata.TagList.Item text="⌘E Edit" color={Color.Blue} onAction={() => setPhase("edit")} />
            </Detail.Metadata.TagList>
          </Detail.Metadata>
        }
        actions={
          <ActionPanel>
            <ActionPanel.Section title="Confirm">
              <Action title={primarySaveTitle} icon={Icon.CheckCircle} onAction={() => void handleSave()} />
              {hasConflict && viz.conflicts.nextFreeStart && (
                <Action
                  title={`Snap to Next Free Slot (${formatTimeShort(viz.conflicts.nextFreeStart)})`}
                  icon={Icon.Clock}
                  shortcut={{ modifiers: ["cmd"], key: "s" }}
                  onAction={() => handleSnapToFreeSlot(viz.conflicts.nextFreeStart!)}
                />
              )}
              <Action
                title="Edit All Details"
                icon={Icon.Pencil}
                shortcut={{ modifiers: ["cmd"], key: "e" }}
                onAction={() => setPhase("edit")}
              />
            </ActionPanel.Section>

            <ActionPanel.Section title="Small Steps (Option + Arrows)">
              <Action
                title={prevAlt ? `Snap to Alternate Date (${prevAlt})` : "Move Earlier (−1 Day)"}
                icon={Icon.ArrowLeft}
                shortcut={{ modifiers: ["opt"], key: "arrowLeft" }}
                onAction={() => handleNudgeDays(-1)}
              />
              <Action
                title={nextAlt ? `Snap to Alternate Date (${nextAlt})` : "Move Later (+1 Day)"}
                icon={Icon.ArrowRight}
                shortcut={{ modifiers: ["opt"], key: "arrowRight" }}
                onAction={() => handleNudgeDays(1)}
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
                    onAction={() => handleNudgeDays(-7)}
                  />
                  <Action
                    title="Move Later (+1 Week)"
                    icon={Icon.ArrowDown}
                    shortcut={{ modifiers: ["opt"], key: "arrowDown" }}
                    onAction={() => handleNudgeDays(7)}
                  />
                </>
              )}
            </ActionPanel.Section>

            <ActionPanel.Section title="Big Jumps (Command + Arrows)">
              <Action
                title={isTimeVertical ? "Jump Earlier (−1 Week)" : "Jump Earlier (−3 Months)"}
                icon={Icon.ChevronUp}
                shortcut={{ modifiers: ["cmd"], key: "arrowUp" }}
                onAction={() => (isTimeVertical ? handleNudgeDays(-7) : handleNudgeMonths(-3))}
              />
              <Action
                title={isTimeVertical ? "Jump Later (+1 Week)" : "Jump Later (+3 Months)"}
                icon={Icon.ChevronDown}
                shortcut={{ modifiers: ["cmd"], key: "arrowDown" }}
                onAction={() => (isTimeVertical ? handleNudgeDays(7) : handleNudgeMonths(3))}
              />
              <Action
                title={isTimeVertical ? "Grid Step Earlier (−1 Day)" : "Jump Earlier (−1 Month)"}
                icon={Icon.ChevronLeft}
                shortcut={{ modifiers: ["cmd"], key: "arrowLeft" }}
                onAction={() => (isTimeVertical ? handleNudgeDays(-1) : handleNudgeMonths(-1))}
              />
              <Action
                title={isTimeVertical ? "Grid Step Later (+1 Day)" : "Jump Later (+1 Month)"}
                icon={Icon.ChevronRight}
                shortcut={{ modifiers: ["cmd"], key: "arrowRight" }}
                onAction={() => (isTimeVertical ? handleNudgeDays(1) : handleNudgeMonths(1))}
              />
            </ActionPanel.Section>

            <ActionPanel.Section title="Span, Duration & Options">
              <Action
                title="Extend Multi Day Span (+1 Day)"
                icon={Icon.PlusCircle}
                shortcut={{ modifiers: ["cmd", "shift"], key: "arrowRight" }}
                onAction={() => handleAdjustSpanDays(1)}
              />
              {spanDays > 1 && (
                <Action
                  title="Shrink Multi Day Span (−1 Day)"
                  icon={Icon.MinusCircle}
                  shortcut={{ modifiers: ["cmd", "shift"], key: "arrowLeft" }}
                  onAction={() => handleAdjustSpanDays(-1)}
                />
              )}
              {!isAllDay && (
                <>
                  <Action
                    title="Shorten Duration (−15 Min)"
                    icon={Icon.Clock}
                    shortcut={{ modifiers: ["cmd", "shift"], key: "arrowUp" }}
                    onAction={() => handleAdjustDurationMinutes(-15)}
                  />
                  <Action
                    title="Extend Duration (+15 Min)"
                    icon={Icon.Clock}
                    shortcut={{ modifiers: ["cmd", "shift"], key: "arrowDown" }}
                    onAction={() => handleAdjustDurationMinutes(15)}
                  />
                  <ActionPanel.Submenu
                    title="Change Duration"
                    icon={Icon.Clock}
                    shortcut={{ modifiers: ["cmd"], key: "d" }}
                  >
                    {QUICK_DURATIONS.map((d) => (
                      <Action key={d.minutes} title={d.label} onAction={() => handleSetDurationMinutes(d.minutes)} />
                    ))}
                  </ActionPanel.Submenu>
                </>
              )}
              <Action
                title={isAllDay ? "Switch to Timed Event" : "Switch to All Day Event"}
                icon={Icon.Calendar}
                shortcut={{ modifiers: ["cmd", "shift"], key: "a" }}
                onAction={handleToggleAllDay}
              />
              {calendars.length > 0 && (
                <ActionPanel.Submenu
                  title="Switch Calendar"
                  icon={Icon.Tray}
                  shortcut={{ modifiers: ["cmd"], key: "l" }}
                >
                  {calendars.map((cal) => (
                    <Action
                      key={cal.id}
                      title={cal.source ? `${cal.title} (${cal.source})` : cal.title}
                      icon={{ source: cal.id === calendarId ? Icon.CheckCircle : Icon.Dot, tintColor: cal.color }}
                      onAction={() => setCalendarId(cal.id)}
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
                    icon={opt.value === alertValue ? Icon.CheckCircle : Icon.Circle}
                    onAction={() => setAlertValue(opt.value)}
                  />
                ))}
              </ActionPanel.Submenu>
            </ActionPanel.Section>

            <ActionPanel.Section title="Prompt & Settings">
              <Action
                title="Refine Prompt"
                icon={Icon.Message}
                shortcut={{ modifiers: ["cmd"], key: "r" }}
                onAction={() => {
                  activeAbortRef.current?.abort();
                  setPhase("prompt");
                }}
              />
              <Action
                title="Reparse Prompt"
                icon={Icon.ArrowClockwise}
                shortcut={{ modifiers: ["cmd", "shift"], key: "r" }}
                onAction={() => void runParse(promptText)}
              />
              <Action
                title="Retry Calendar Access"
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
  // PHASE 3 (EDGE CASES): FULL EDIT FORM
  // =========================================================================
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
            onAction={() => setPhase("confirm")}
          />
          <Action
            title="Refine Prompt"
            icon={Icon.Pencil}
            shortcut={{ modifiers: ["cmd"], key: "r" }}
            onAction={() => {
              activeAbortRef.current?.abort();
              setPhase("prompt");
            }}
          />
          <Action
            title="Reparse Prompt"
            icon={Icon.ArrowClockwise}
            shortcut={{ modifiers: ["cmd", "shift"], key: "r" }}
            onAction={() => void runParse(promptText)}
          />
          <Action
            title="Retry Calendar Access"
            icon={Icon.Calendar}
            shortcut={{ modifiers: ["cmd", "shift"], key: "c" }}
            onAction={() => void reloadCalendars(true)}
          />
          <Action
            title="Paste & Parse Clipboard"
            icon={Icon.Clipboard}
            shortcut={{ modifiers: ["cmd", "shift"], key: "v" }}
            onAction={() => void handleLoadClipboard()}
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

      <Form.TextField id="title" title="Title" placeholder="Event title" value={title} onChange={setTitle} />

      {calendars.length > 0 && (
        <Form.Dropdown id="calendarId" title="Calendar" value={calendarId} onChange={setCalendarId}>
          {!calendarId && <Form.Dropdown.Item value="" title="Select a calendar…" />}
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

      <Form.Checkbox id="isAllDay" label="All-day event" value={isAllDay} onChange={setIsAllDay} />

      <Form.DatePicker
        id="startDate"
        title="Starts"
        type={isAllDay ? Form.DatePicker.Type.Date : Form.DatePicker.Type.DateTime}
        value={startDate}
        onChange={(newStart) => {
          if (!newStart) return;
          const prevDuration = Math.max(15 * 60_000, endDate.getTime() - startDate.getTime());
          setStartDate(newStart);
          setAlternateDates([]);
          setSourceTimezone(null);
          setSourceTimeSummary(null);
          if (!isAllDay && newStart.getTime() >= endDate.getTime()) {
            setEndDate(new Date(newStart.getTime() + prevDuration));
          } else if (isAllDay && formatLocalDateOnly(newStart) > formatLocalDateOnly(endDate)) {
            setEndDate(newStart);
          }
        }}
      />

      <Form.DatePicker
        id="endDate"
        title="Ends"
        type={isAllDay ? Form.DatePicker.Type.Date : Form.DatePicker.Type.DateTime}
        value={endDate}
        onChange={(newEnd) => {
          if (newEnd) setEndDate(newEnd);
        }}
      />

      <Form.Separator />

      <Form.TextField
        id="location"
        title="Location"
        placeholder="Optional location or room"
        value={location}
        onChange={setLocation}
      />

      <Form.Dropdown id="alert" title="Alert" value={alertValue} onChange={setAlertValue}>
        {alertOptions.map((opt) => (
          <Form.Dropdown.Item key={opt.value} value={opt.value} title={opt.title} />
        ))}
      </Form.Dropdown>

      <Form.TextField id="url" title="URL" placeholder="Optional meeting link" value={url} onChange={setUrl} />

      <Form.TextArea
        id="notes"
        title="Notes"
        placeholder="Optional notes or details"
        value={notes}
        onChange={setNotes}
      />
    </Form>
  );
}
