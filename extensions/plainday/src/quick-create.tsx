import {
  Action,
  ActionPanel,
  Clipboard,
  Color,
  confirmAlert,
  environment,
  getPreferenceValues,
  Icon,
  List,
  LocalStorage,
  open,
  openCommandPreferences,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  addDays,
  addEvent,
  CalEvent,
  dayKey,
  displayColor,
  formatRange,
  formatTime,
  isDeclined,
  isVisibleColor,
  listEvents,
  mdEscape,
  parseDayKey,
  refreshSources,
  sameDay,
} from "./events";
import {
  createMeetEvent,
  CreatedMeet,
  GoogleCancelledError,
  GoogleCreateError,
  GoogleSetupError,
  GoogleSignInError,
  GoogleTarget,
  signOut,
} from "./google";
import { failureText, googleCalendarDayUrl, googleCalendarId, mayExist, withAuthUser } from "./google-event";
import {
  Attempt,
  cancel,
  claim,
  forgetMaybeCreated,
  holder,
  maybeCreated,
  release,
  rememberMaybeCreated,
  startSending,
  startSigningIn,
  viewLifecycle,
} from "./create-slot";
import { parseQuickEvent, slugify } from "./quick-event/parse";
import { CalendarItem } from "./types";
import { listCalendars } from "./utils";

/* ------------------------------------------------------------------ *
 * Calendars and /tokens
 * ------------------------------------------------------------------ */

interface Choice {
  cal: CalendarItem;
  slug: string;
}

/** Writable calendars with a unique /slug each: the title, plus the account when titles repeat. */
function choicesFor(calendars: CalendarItem[]): Choice[] {
  const writable = calendars.filter((c) => c.writable !== false);
  const count = new Map<string, number>();
  for (const c of writable) count.set(slugify(c.title), (count.get(slugify(c.title)) ?? 0) + 1);
  return writable.map((cal) => {
    const base = slugify(cal.title) || "calendar";
    return { cal, slug: (count.get(base) ?? 0) > 1 ? `${base}-${slugify(cal.source)}` : base };
  });
}

/** Exact slug, else the one slug starting with the token, else the one with a word starting with it. */
function resolveToken(token: string, choices: Choice[]): { choice?: Choice; matches: Choice[] } {
  const exact = choices.find((c) => c.slug === token);
  if (exact) return { choice: exact, matches: [exact] };
  const prefix = choices.filter((c) => c.slug.startsWith(token));
  if (prefix.length) return { choice: prefix.length === 1 ? prefix[0] : undefined, matches: prefix };
  const word = choices.filter((c) => c.slug.split("-").some((w) => w.startsWith(token)));
  return { choice: word.length === 1 ? word[0] : undefined, matches: word };
}

/** The Google calendar behind an EventKit calendar, when it is one. */
function googleTarget(cal: CalendarItem): GoogleTarget | undefined {
  const calendarId = googleCalendarId(cal.caldavPath);
  if (!calendarId || !cal.sourceId) return undefined;
  return { calendarId, sourceId: cal.sourceId, sourceTitle: cal.source, calendarTitle: cal.title };
}

function tint(hex?: string): string | Color {
  const dark = environment.appearance === "dark";
  if (!hex) return Color.SecondaryText;
  const shown = displayColor(hex, dark);
  return isVisibleColor(shown, dark) ? shown : Color.SecondaryText;
}

// The tag argument keeps this out of other loaders' useCachedPromise cache slot (keyed on args).
// eslint-disable-next-line @typescript-eslint/no-unused-vars
async function loadCalendars(_tag: "calendars"): Promise<CalendarItem[]> {
  return listCalendars();
}

async function loadDayEvents(key: string): Promise<CalEvent[]> {
  const d = parseDayKey(key);
  return listEvents(d, addDays(d, 1));
}

/** The Google account (its address) that last created an event for this EventKit source, for web links. */
const accountKey = (sourceId: string) => `google-account-${sourceId}`;

/* ------------------------------------------------------------------ *
 * Create mode
 * ------------------------------------------------------------------ */

const EXAMPLES = [
  "Lunch Fri 12:30-1:30 at Blossom /home",
  "Standup 9:30 for 15 min",
  "Offsite Oct 5",
  "Call re: budget tomorrow 3pm /work",
];

/** An event created in Google with ⌘↵, shown until Done. */
interface Created {
  result: CreatedMeet;
  copied: boolean;
  title: string;
  when: string;
  calendar: string;
  start: Date;
}

export function QuickCreate({ day, onCreated }: { day: Date; onCreated: (d: Date) => void }) {
  const { pop } = useNavigation();
  const prefs = getPreferenceValues<{ defaultDuration?: string }>();
  const defaultMinutes = Number(prefs.defaultDuration) || 30;
  const [text, setText] = useState("");
  const [saving, setSaving] = useState(false);
  const [created, setCreated] = useState<Created>();
  const mine = useRef<Attempt | undefined>(undefined);
  const viewOpen = useRef(true);
  const toastRef = useRef<Toast | undefined>(undefined);

  // Closing the view during a sign-in abandons it: nothing will be sent, so free ↵ and ⌘↵ at once,
  // and take its spinner with it
  useEffect(
    viewLifecycle(viewOpen, mine, () => void toastRef.current?.hide()),
    [],
  );

  const { data: calendars, isLoading: calLoading } = useCachedPromise(loadCalendars, ["calendars"], {
    onError: () => undefined,
  });
  const choices = useMemo(() => choicesFor(calendars ?? []), [calendars]);

  const parsed = useMemo(() => parseQuickEvent(text, { day, defaultMinutes }), [text, day, defaultMinutes]);
  const token = parsed.calendarToken ? resolveToken(parsed.calendarToken, choices) : undefined;
  const fallback = choices.find((c) => c.cal.isDefault) ?? choices[0];
  const target = token ? token.choice : fallback;
  const google = target ? googleTarget(target.cal) : undefined;

  const { data: dayEvents } = useCachedPromise(loadDayEvents, [dayKey(parsed.start)], {
    keepPreviousData: true,
    onError: () => undefined,
  });

  // Typing "/…" as the last word: suggest calendars
  const partial = text.match(/(?:^|\s)\/([\w-]*)$/);
  const suggestions = partial
    ? choices.filter((c) => !partial[1] || resolveToken(partial[1].toLowerCase(), [c]).matches.length > 0)
    : [];

  function pickCalendar(c: Choice) {
    const cut = text.length - (partial ? partial[1].length + 1 : 0);
    setText(`${text.slice(0, cut)}/${c.slug} `);
  }

  /** Takes the one-create slot, synchronously, so a second key press can't slip in. */
  function take(phase: Attempt["phase"]): Attempt | undefined {
    const a = claim(phase);
    if (!a) {
      // A second press in this view is ignored silently; another view's create gets a word
      if (holder() !== mine.current)
        void showToast({ style: Toast.Style.Failure, title: "Still creating the last event…" });
      return undefined;
    }
    mine.current = a;
    return a;
  }

  /** Shows why the event can't be created yet, if it can't; then asks if a lost reply may have created it. */
  async function ready(): Promise<boolean> {
    const warnings: string[] = [];
    if (!parsed.title) warnings.push("Type a title");
    if (!target)
      warnings.push(
        parsed.calendarToken ? `No single calendar matches /${parsed.calendarToken}` : "No writable calendar",
      );
    if (warnings.length) {
      await showToast({ style: Toast.Style.Failure, title: "Can't create yet", message: warnings.join(" · ") });
      return false;
    }
    const m = maybeCreated();
    if (m) {
      const on = m.start.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
      const again = await confirmAlert({
        title: "Create it again?",
        message: `Google may already have created “${m.title}” (${on}) on the last try. Check Google Calendar on the web first.`,
        primaryAction: { title: "Create Again" },
      });
      if (!again) return false;
      forgetMaybeCreated(); // checked: the answer holds until another reply is lost
    }
    return true;
  }

  async function create() {
    const a = take("sending");
    if (!a) return;
    if (!(await ready())) return release(a);
    setSaving(true);
    const toast = await showToast({ style: Toast.Style.Animated, title: "Creating event…" });
    try {
      await addEvent({
        calendarId: target!.cal.id,
        title: parsed.title,
        start: parsed.start,
        end: parsed.end,
        allDay: parsed.allDay,
        location: parsed.location,
      });
      toast.style = Toast.Style.Success;
      toast.title = `Created “${parsed.title}”`;
      toast.message = `${whenText()} · ${target!.cal.title}`;
      release(a);
      onCreated(parsed.start);
      pop();
    } catch (e) {
      toast.style = Toast.Style.Failure;
      toast.title = "Couldn't create the event";
      toast.message = (e as Error).message;
      release(a);
      setSaving(false);
    }
  }

  async function createWithMeet() {
    const a = take("signing-in");
    if (!a) return;
    if (!target) {
      await ready(); // shows why
      return release(a);
    }
    const cal = target.cal;
    if (!google) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Meet needs a Google calendar",
        message: `${cal.title} (${cal.source}) isn't one. Pick a Google calendar with /.`,
      });
      return release(a);
    }
    if (!(await ready())) return release(a);
    setSaving(true);
    const toast = await showToast({ style: Toast.Style.Animated, title: "Creating event with Google Meet…" });
    toastRef.current = toast;
    const cancelAction: Toast.ActionOptions = {
      title: "Cancel",
      onAction: () => {
        if (!cancel(a)) return; // the insert is already on its way; its result will show
        setSaving(false);
        void toast.hide();
      },
    };

    let result: CreatedMeet;
    try {
      result = await createMeetEvent(
        google,
        { title: parsed.title, start: parsed.start, end: parsed.end, allDay: parsed.allDay, location: parsed.location },
        {
          signingIn: () => {
            if (!startSigningIn(a, viewOpen.current)) throw new GoogleCancelledError();
            toast.primaryAction = cancelAction;
          },
          beforeSend: () => {
            if (!startSending(a)) throw new GoogleCancelledError();
            toast.primaryAction = undefined;
          },
        },
      );
    } catch (e) {
      if (e instanceof GoogleCancelledError || a.abandoned) {
        // Cancelled, or its view closed, before anything was sent: nothing to report, and a newer
        // attempt may own the view's spinner by now
        release(a);
        void toast.hide();
        return;
      }
      toast.style = Toast.Style.Failure;
      if (e instanceof GoogleSetupError) {
        toast.title = e.empty ? "Google isn't set up" : "The Google client ID doesn't look right";
        toast.message =
          "Nothing was created. Set the Google client ID in Navigate Calendar's settings (see the README).";
        toast.primaryAction = { title: "Open Preferences", onAction: () => openCommandPreferences() };
      } else if (e instanceof GoogleSignInError) {
        toast.title = "Couldn't sign in to Google";
        toast.message = `Nothing was created. ${e.message}`;
      } else if (e instanceof GoogleCreateError) {
        const t = failureText(e.failure, cal.title);
        toast.title = t.title;
        toast.message = t.message;
        if (mayExist(e.failure)) {
          rememberMaybeCreated({ title: parsed.title, start: parsed.start });
          const account = await LocalStorage.getItem<string>(accountKey(google.sourceId));
          toast.primaryAction = {
            title: "Open Google Calendar",
            onAction: () => open(googleCalendarDayUrl(parsed.start, account)),
          };
        } else if (e.failure.kind === "no-access" || e.failure.kind === "scope") {
          toast.primaryAction = {
            title: "Reconnect Google Account",
            onAction: async () => {
              await signOut(google);
              await showToast({
                style: Toast.Style.Success,
                title: "Signed out",
                message: "Press ⌘↵ to sign in again.",
              });
            },
          };
        }
      } else {
        // Unexpected: assume the worst, so a retry asks first
        rememberMaybeCreated({ title: parsed.title, start: parsed.start });
        toast.title = "Something went wrong";
        toast.message = `Check Google Calendar on the web before trying again. ${(e as Error).message}`;
      }
      release(a);
      setSaving(false);
      return;
    }

    // The event exists from here on: nothing below may say "Nothing was created" or free a retry
    forgetMaybeCreated();
    const creator = result.event.creator?.email;
    if (creator) void LocalStorage.setItem(accountKey(google.sourceId), creator);
    let copied = false;
    if (result.meetLink) {
      try {
        await Clipboard.copy(result.meetLink);
        copied = true;
      } catch {
        // shown as not copied; the link is still in the preview
      }
    }
    setCreated({
      result,
      copied,
      title: parsed.title,
      when: whenText(),
      calendar: `${cal.title} · ${cal.source}`,
      start: parsed.start,
    });
    toast.style = Toast.Style.Success;
    toast.title = result.meetLink ? "Created with Google Meet" : "Created without a Meet link";
    toast.message = copied ? "Link copied" : undefined;
    release(a);
    setSaving(false);
    void refreshSources();
  }

  function whenText(): string {
    const date = parsed.start.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
    if (parsed.allDay) {
      if (sameDay(parsed.start, parsed.end)) return `${date}, all day`;
      const endDate = parsed.end.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
      return `${date} – ${endDate}, all day`;
    }
    const mins = Math.round((parsed.end.getTime() - parsed.start.getTime()) / 60000);
    const dur = `${Math.floor(mins / 60)}h${String(mins % 60).padStart(2, "0")}`;
    return `${date}, ${formatTime(parsed.start)} – ${formatTime(parsed.end)} (${dur})`;
  }

  function previewMarkdown(): string {
    if (!text.trim()) {
      return [
        "### New event",
        "",
        "Type the event in one line, for example:",
        "",
        ...EXAMPLES.map((x) => `- \`${x}\``),
        "",
        "`/` picks a calendar. A time with no date goes on the day you had selected.",
        "",
        "⌘↵ creates it in Google Calendar with a Google Meet link (Google calendars only).",
      ].join("\n");
    }
    const lines = [`### ${mdEscape(parsed.title || "(no title yet)")}`, "", `**${whenText()}**`];
    const warn = [...parsed.warnings];
    if (parsed.calendarToken && !target) {
      const m = token?.matches ?? [];
      warn.push(
        m.length > 1
          ? `/${parsed.calendarToken} matches ${m.map((c) => "/" + c.slug).join(", ")}`
          : `No calendar matches /${parsed.calendarToken}`,
      );
    }
    if (warn.length) lines.push("", ...warn.map((w) => `⚠️ ${mdEscape(w)}  `));

    const others = (dayEvents ?? []).filter((e) => !isDeclined(e));
    const dayLabel = parsed.start.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" });
    lines.push("", "---", "", `**Also on ${dayLabel}**`, "");
    if (!others.length) lines.push("_Nothing else_");
    for (const e of others) {
      const overlaps = !parsed.allDay && !e.allDay && new Date(e.start) < parsed.end && new Date(e.end) > parsed.start;
      lines.push(
        `${overlaps ? "⚠️ " : ""}**${formatRange(e, parsed.start)}** · ${mdEscape(e.title || "(No title)")}  `,
      );
    }
    return lines.join("\n");
  }

  if (created) {
    const { result } = created;
    const link = result.meetLink;
    const done = () => {
      onCreated(created.start);
      pop();
    };
    const meetLine = link
      ? `📹 **Google Meet:** [${link.replace(/^https:\/\//, "")}](${link})${created.copied ? "  \n_Copied to the clipboard_" : ""}`
      : result.meet === "pending"
        ? "⏳ Google is still adding the Meet link. Open the event in Google Calendar to see it."
        : "⚠️ Google created the event without a Meet link.";
    const markdown = [
      `### ✅ ${mdEscape(created.title)}`,
      "",
      `**${created.when}**`,
      "",
      meetLine,
      "",
      "---",
      "",
      "_The month view shows the event once Calendar syncs it from Google._",
    ].join("\n");
    const openInGoogle = (
      <Action.OpenInBrowser
        title="Open in Google Calendar"
        icon={Icon.Globe}
        url={withAuthUser(result.event.htmlLink, result.event.creator?.email)}
        shortcut={{ modifiers: ["cmd"], key: "o" }}
      />
    );
    const doneAction = (
      <Action title="Done" icon={Icon.Checkmark} shortcut={{ modifiers: ["cmd"], key: "return" }} onAction={done} />
    );
    return (
      <List
        navigationTitle="Event Created"
        searchText={text}
        onSearchTextChange={() => undefined}
        filtering={false}
        isShowingDetail
      >
        <List.Item
          title={created.title}
          subtitle={created.when}
          icon={{ source: Icon.CheckCircle, tintColor: Color.Green }}
          detail={
            <List.Item.Detail
              markdown={markdown}
              metadata={
                <List.Item.Detail.Metadata>
                  <List.Item.Detail.Metadata.Label title="Calendar" text={created.calendar} />
                  {result.event.creator?.email && (
                    <List.Item.Detail.Metadata.Label title="Created as" text={result.event.creator.email} />
                  )}
                </List.Item.Detail.Metadata>
              }
            />
          }
          actions={
            link ? (
              <ActionPanel>
                <Action.OpenInBrowser title="Join Google Meet" icon={Icon.Video} url={link} />
                {doneAction}
                <Action.CopyToClipboard
                  title="Copy Meet Link"
                  content={link}
                  shortcut={{ modifiers: ["cmd", "shift"], key: "c" }}
                />
                {openInGoogle}
              </ActionPanel>
            ) : (
              <ActionPanel>
                {openInGoogle}
                {doneAction}
              </ActionPanel>
            )
          }
        />
      </List>
    );
  }

  return (
    <List
      navigationTitle="New Event"
      searchBarPlaceholder="Lunch Fri 12:30 at Blossom /home"
      searchText={text}
      onSearchTextChange={setText}
      filtering={false}
      isLoading={calLoading || saving}
      isShowingDetail={!partial}
    >
      {partial ? (
        suggestions.length ? (
          <List.Section title="Calendars">
            {suggestions.map((c) => (
              <List.Item
                key={c.cal.id}
                title={c.cal.title}
                subtitle={c.cal.source}
                accessories={[{ text: `/${c.slug}` }]}
                icon={{ source: Icon.CircleFilled, tintColor: tint(c.cal.color) }}
                actions={
                  <ActionPanel>
                    <Action title="Use Calendar" icon={Icon.Checkmark} onAction={() => pickCalendar(c)} />
                  </ActionPanel>
                }
              />
            ))}
          </List.Section>
        ) : (
          <List.EmptyView icon={Icon.Calendar} title={`No calendar matches /${partial[1]}`} />
        )
      ) : (
        <List.Item
          title={text.trim() ? parsed.title || "(no title yet)" : "New event"}
          subtitle={text.trim() ? whenText() : "Type the event above"}
          icon={{ source: Icon.Plus, tintColor: tint(target?.cal.color) }}
          detail={
            <List.Item.Detail
              markdown={previewMarkdown()}
              metadata={
                text.trim() ? (
                  <List.Item.Detail.Metadata>
                    <List.Item.Detail.Metadata.Label
                      title="Calendar"
                      icon={target ? { source: Icon.CircleFilled, tintColor: tint(target.cal.color) } : Icon.Warning}
                      text={target ? `${target.cal.title} · ${target.cal.source}` : "Not resolved"}
                    />
                    {parsed.location && <List.Item.Detail.Metadata.Label title="Location" text={parsed.location} />}
                    {google && (
                      <List.Item.Detail.Metadata.Label title="Google Meet" icon={Icon.Video} text="⌘↵ adds a link" />
                    )}
                  </List.Item.Detail.Metadata>
                ) : undefined
              }
            />
          }
          actions={
            <ActionPanel>
              <Action title="Create Event" icon={Icon.Plus} onAction={create} />
              <Action
                title="Create with Google Meet"
                icon={Icon.Video}
                shortcut={{ modifiers: ["cmd"], key: "return" }}
                onAction={createWithMeet}
              />
            </ActionPanel>
          }
        />
      )}
    </List>
  );
}
