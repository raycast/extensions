import { Action, ActionPanel, Form, LocalStorage } from "@raycast/api";
import { useEffect, useMemo, useState } from "react";
import { QuickAddError, localDay, readAvailability } from "../api";
import { Day, Show, openDays, showsFor, weekFor } from "../availability";
import { SITE } from "../places";
import { send } from "../send";
import { FormProps, NotesField, WhatField, oneLine } from "./what-field";

const LENGTHS = [
  { minutes: 15, title: "15 minutes" },
  { minutes: 30, title: "30 minutes" },
  { minutes: 45, title: "45 minutes" },
  { minutes: 60, title: "1 hour" },
  { minutes: 90, title: "1.5 hours" },
  { minutes: 120, title: "2 hours" },
  { minutes: 180, title: "3 hours" },
  { minutes: 240, title: "4 hours" },
];

const SHOWS: Record<Show, { icon: string; title: string }> = {
  work: { icon: "💼", title: "Work hours" },
  level_1: { icon: "1️⃣", title: "Level 1: time-sensitive and crucial" },
  level_2: { icon: "2️⃣", title: "Level 2: default all important meetings" },
  level_3: { icon: "3️⃣", title: "Level 3: ad hoc meeting requests" },
  full: { icon: "🗓️", title: "Full calendar: every time" },
};
const LEVELS_PAGE = `${SITE}/delegation?view=calendar&section=levels-of-availability`;
const SHOW_KEY = "calendar-show";
const OTHER = "other";
const NONE = "none";

function nextHour() {
  const start = new Date();
  start.setHours(start.getHours() + 1, 0, 0, 0);
  return start;
}

const atNine = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate(), 9);
const day = (date: Date) => date.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" });
const time = (date: Date) => date.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });

function dayTitle(item: Day) {
  const today = new Date();
  const tomorrow = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1);
  const lead = item.value === localDay(today) ? "Today · " : item.value === localDay(tomorrow) ? "Tomorrow · " : "";
  return `${lead}${day(item.date)}${item.open ? "" : " (full)"}`;
}

export function CalendarEventForm(props: FormProps) {
  const [title, setTitle] = useState(oneLine(props.words));
  const [calendar, setCalendar] = useState<Awaited<ReturnType<typeof readAvailability>> | undefined>();
  const [problem, setProblem] = useState<string | undefined>();
  const [showPicked, setShowPicked] = useState<string | undefined>();
  const [dayPicked, setDayPicked] = useState("");
  const [timePicked, setTimePicked] = useState("");
  // The date and time typed by hand: "Another time…", or whenever the calendar can't be seen.
  const [byHand, setByHand] = useState(false);
  const [typedStart, setTypedStart] = useState<Date | null>(nextHour);
  const [minutes, setMinutes] = useState("60");
  const [notes, setNotes] = useState(props.notes);
  const [titleError, setTitleError] = useState<string | undefined>();
  const [startError, setStartError] = useState<string | undefined>();
  const [sending, setSending] = useState(false);

  useEffect(() => {
    LocalStorage.getItem<string>(SHOW_KEY).then((saved) => setShowPicked((now) => now ?? saved));
    readAvailability()
      .then(setCalendar)
      .catch((caught) => {
        setProblem(caught instanceof QuickAddError ? caught.message : "Couldn't see your calendar.");
        setByHand(true);
      });
  }, []);

  // Levels are each person's own, set in Life OS. Until they are, there are only work hours and the full calendar.
  const shows = showsFor(calendar?.levels ?? []);
  const noLevels = shows.includes("work");
  const show = shows.find((item) => item === showPicked) ?? shows.find((item) => item === "level_2") ?? shows[0];
  const days = useMemo(
    () =>
      calendar ? openDays(calendar.busy, weekFor(show, calendar.workday, calendar.levels ?? []), Number(minutes)) : [],
    [calendar, show, minutes],
  );
  // What was picked, while it is still on offer; otherwise the first opening.
  const onDay = days.find((item) => item.value === dayPicked) ?? days.find((item) => item.open) ?? days[0];
  // A date typed by hand keeps the menus beside it: Day follows what was typed, and any choice in a menu leads back.
  const typedDay = byHand ? days.find((item) => typedStart && item.value === localDay(typedStart)) : undefined;
  const shownDay = byHand ? typedDay : onDay;
  const onTime = onDay?.times.find((item) => item.value === timePicked) ?? onDay?.times.find((item) => item.open);
  const loading = !calendar && !problem;
  const start = byHand ? typedStart : (onTime?.start ?? null);

  function typeTime() {
    setTypedStart(onTime?.start ?? (onDay ? atNine(onDay.date) : nextHour()));
    setByHand(true);
  }

  /** Another day starts just past the ones on offer, at the time already chosen. */
  function typeDay() {
    const from = onTime?.start ?? atNine(new Date());
    const last = days[days.length - 1]?.date ?? new Date();
    setTypedStart(
      new Date(last.getFullYear(), last.getMonth(), last.getDate() + 1, from.getHours(), from.getMinutes()),
    );
    setByHand(true);
  }

  function pickDay(value: string) {
    if (value === (shownDay?.value ?? OTHER)) return;
    if (startError) setStartError(undefined);
    if (value === OTHER) return typeDay();
    // The time carries over only while it is free on the new day; otherwise that day's first opening is chosen.
    const sameTime = days.find((item) => item.value === value)?.times.find((item) => item.value === timePicked);
    if (!sameTime?.open) setTimePicked("");
    setDayPicked(value);
    setByHand(false);
  }

  function pickTime(value: string) {
    if (value === NONE || value === (byHand ? OTHER : onTime?.value)) return;
    if (value === OTHER) return typeTime();
    if (shownDay) setDayPicked(shownDay.value);
    setTimePicked(value);
    setByHand(false);
  }

  // A day chosen without a time is an all-day event.
  const allDay = byHand && start !== null && Form.DatePicker.isFullDay(start);

  async function add() {
    if (sending || loading) return;
    const name = title.trim();
    if (!name) setTitleError("Give the event a name");
    if (!start) setStartError("Choose an open time");
    if (!name || !start) return;
    setSending(true);
    const added = await send(
      {
        action: "calendar_event",
        title: name,
        start: allDay ? localDay(start) : start.toISOString(),
        allDay,
        minutes: Number(minutes),
        timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        notes,
      },
      "Adding to your calendar…",
      `Added "${name}" · ${day(start)}${allDay ? "" : ` at ${time(start)}`}`,
    );
    if (!added) setSending(false);
  }

  return (
    <Form
      isLoading={sending || loading}
      searchBarAccessory={
        calendar && noLevels ? (
          <Form.LinkAccessory text="Set up your levels of availability" target={LEVELS_PAGE} />
        ) : undefined
      }
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Add Calendar Event" onSubmit={add} />
          {calendar && (
            <Action.OpenInBrowser
              title={noLevels ? "Set up Levels of Availability" : "Edit Levels of Availability"}
              url={LEVELS_PAGE}
            />
          )}
          <Action.OpenInBrowser title="Open Google Calendar" url="https://calendar.google.com/" />
        </ActionPanel>
      }
    >
      <WhatField value="calendar_event" words={title} notes={notes} busy={sending} onSwitch={props.onSwitch} />
      <Form.TextField
        id="title"
        title="Title"
        placeholder="Lunch with Sam to plan the leadership retreat"
        value={title}
        error={titleError}
        autoFocus
        onChange={(value) => {
          setTitle(value);
          if (titleError) setTitleError(undefined);
        }}
      />
      {allDay ? (
        <Form.Description title="How Long" text="All day" />
      ) : (
        <Form.Dropdown id="minutes" title="How Long" value={minutes} onChange={setMinutes}>
          {LENGTHS.map((item) => (
            <Form.Dropdown.Item key={item.minutes} value={String(item.minutes)} title={item.title} />
          ))}
        </Form.Dropdown>
      )}
      {!problem && (
        <>
          {calendar && (
            <Form.Dropdown
              id="show"
              title={noLevels ? "Show" : "What kind of meeting is it?"}
              value={show}
              onChange={(value) => {
                if (value === show) return;
                setShowPicked(value);
                setTimePicked("");
                setByHand(false);
                LocalStorage.setItem(SHOW_KEY, value);
              }}
            >
              {shows.map((item) => (
                <Form.Dropdown.Item key={item} value={item} icon={SHOWS[item].icon} title={SHOWS[item].title} />
              ))}
            </Form.Dropdown>
          )}
          {onDay ? (
            <>
              <Form.Dropdown
                id="day"
                title="Day"
                value={shownDay?.value ?? OTHER}
                error={byHand ? undefined : startError}
                onChange={pickDay}
              >
                {days.map((item) => (
                  <Form.Dropdown.Item
                    key={item.value}
                    value={item.value}
                    icon={item.open ? "🟢" : "⚪"}
                    title={dayTitle(item)}
                  />
                ))}
                <Form.Dropdown.Item value={OTHER} title="Another day…" />
              </Form.Dropdown>
              {shownDay && (
                <Form.Dropdown
                  id="time"
                  title="Time"
                  value={byHand ? OTHER : (onTime?.value ?? NONE)}
                  onChange={pickTime}
                >
                  {!byHand && !onTime && <Form.Dropdown.Item value={NONE} icon="⚪" title="No open times this day" />}
                  {shownDay.times.map((item) => (
                    <Form.Dropdown.Item
                      key={item.value}
                      value={item.value}
                      icon={item.open ? "🟢" : "⚪"}
                      title={`${time(item.start)}${item.open ? "" : " (busy)"}`}
                    />
                  ))}
                  <Form.Dropdown.Item value={OTHER} title="Another time…" />
                </Form.Dropdown>
              )}
            </>
          ) : (
            <Form.Description title="Day" text="Finding your open times…" />
          )}
        </>
      )}
      {byHand && (
        <Form.DatePicker
          id="start"
          title="Starts"
          type={Form.DatePicker.Type.DateTime}
          value={typedStart}
          error={startError}
          onChange={(value) => {
            setTypedStart(value);
            if (startError) setStartError(undefined);
          }}
        />
      )}
      {problem && <Form.Description text={`${problem} You can still choose a time yourself.`} />}
      <NotesField value={notes} onChange={setNotes} />
      <Form.Description text="Press ⌘ Return to add it to your Google Calendar." />
    </Form>
  );
}
