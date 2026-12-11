import {
  Action,
  ActionPanel,
  Alert,
  Color,
  confirmAlert,
  Icon,
  Image,
  Keyboard,
  List,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { ReactNode, useEffect, useState } from "react";
import { DroppyGate } from "./components/DroppyGate";
import { LoadFailure } from "./components/LoadFailure";
import { asDroppyError, openDroppy, openDroppyLink, tool } from "./lib/droppy";
import { showDroppyFailure, withToast } from "./lib/feedback";
import { formatClock, formatDuration, formatMinutes } from "./lib/format";
import { useLiveRefresh } from "./lib/hooks";
import { DroppyBlue, DroppyIcon, Glyph, Muted, tinted } from "./lib/theme";

// MARK: - timers_status, as TimersMCPCapability.statusJSON builds it

type PomodoroSection = {
  id: string;
  name: string;
  kind: "focus" | "break";
  presets_minutes: number[];
  minutes: number;
};

type Pomodoro = {
  available: boolean;
  active: boolean;
  completed_sessions?: number;
  selected?: { section: string; minutes: number };
  sections?: PomodoroSection[];
  run_mode?: "countdown" | "stopwatch";
  kind?: "focus" | "break";
  paused?: boolean;
  elapsed_seconds?: number;
  section?: string;
  duration_seconds?: number;
  overtime?: boolean;
  overtime_seconds?: number;
  remaining_seconds?: number;
  ends_at?: string;
};

type AppleClockTimer = { remaining_seconds: number; read_only: boolean; title?: string; ends_at?: string };

type StayAwake = {
  available: boolean;
  active: boolean;
  mode?: "display" | "system" | "lid_closed";
  automatic?: boolean;
  duration?: "until_stopped" | "timed";
  remaining_seconds?: number;
  ends_at?: string;
  reason?: string;
  lid_closed_held_by_another_app?: boolean;
};

type TimersStatus = {
  pomodoro: Pomodoro;
  stay_awake: StayAwake;
  focus?: { active: boolean };
  apple_clock_timer?: AppleClockTimer | null;
};

type Sample = { status: TimersStatus; fetchedAt: number };

/** Pomodoro's own bounds (PomodoroManager.minTimerMinutes / maxTimerMinutes). */
const MIN_MINUTES = 1;
const MAX_MINUTES = 480;
const COMMON_LENGTHS = [1, 3, 5, 10, 15, 25, 30, 45, 60, 90];
const REFRESH_MS = 5000;
/** A cached sample older than this is shown as it was, not counted on. */
const STALE_MS = 15_000;

async function fetchStatus(): Promise<Sample> {
  return { status: await tool<TimersStatus>("timers_status"), fetchedAt: Date.now() };
}

// MARK: - Starting, with the one question Droppy leaves to us

/** Droppy refuses a start while a session runs and names `replace_running` in the refusal. */
function isRunningRefusal(error: unknown): boolean {
  const droppyError = asDroppyError(error);
  return droppyError.kind === "failed" && /replace_running/.test(droppyError.message);
}

function replaceQuestion(message: string): { title: string; message: string } {
  const what = message.split(/\.\s+Stop it/)[0].trim();
  const session = /^A (.+?) session is running/.exec(what);
  const name = session
    ? session[1]
    : /stopwatch is running/i.test(what)
      ? "Stopwatch"
      : /Stay Awake is already on/i.test(what)
        ? "Stay Awake"
        : "Session";
  return { title: `Replace the Running ${name}?`, message: `${what}.` };
}

/**
 * Starts something in Droppy. A start Droppy refuses because a session
 * runs asks once, then retries with `replace_running: true`.
 */
async function startReplacing(
  name: string,
  args: Record<string, unknown>,
  labels: { working: string; done: string },
): Promise<boolean> {
  const toast = await showToast({ style: Toast.Style.Animated, title: labels.working });
  try {
    await tool(name, args);
    toast.style = Toast.Style.Success;
    toast.title = labels.done;
    return true;
  } catch (error) {
    if (!isRunningRefusal(error)) {
      await toast.hide();
      await showDroppyFailure(error);
      return false;
    }
    await toast.hide();
    const question = replaceQuestion(asDroppyError(error).message);
    const replace = await confirmAlert({
      title: question.title,
      message: question.message,
      icon: DroppyIcon,
      primaryAction: { title: "Replace", style: Alert.ActionStyle.Destructive },
    });
    if (!replace) return false;
    const result = await withToast(labels, () => tool(name, { ...args, replace_running: true }));
    return result !== undefined;
  }
}

// MARK: - Live time

function useNow(): number {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

function elapsedSince(sample: Sample, now: number): number {
  const age = now - sample.fetchedAt;
  return age >= 0 && age < STALE_MS ? age / 1000 : 0;
}

function kindLabel(pomodoro: Pomodoro): "Focus" | "Break" | "Timer" | "Stopwatch" {
  if (pomodoro.run_mode === "stopwatch") return "Stopwatch";
  if (pomodoro.section && /timer/i.test(pomodoro.section)) return "Timer";
  return pomodoro.kind === "break" ? "Break" : "Focus";
}

function kindIcon(kind: string): Image.ImageLike {
  switch (kind) {
    case "Stopwatch":
      return tinted(Icon.Stopwatch);
    case "Timer":
      return tinted(Icon.Hourglass);
    case "Break":
      return tinted(Icon.Mug);
    default:
      return tinted(Icon.BullsEye);
  }
}

function lengthTitle(minutes: number): string {
  if (minutes % 60 === 0) {
    const hours = minutes / 60;
    return hours === 1 ? "1 Hour" : `${hours} Hours`;
  }
  return minutes === 1 ? "1 Minute" : `${minutes} Minutes`;
}

const STAY_AWAKE_MODES: Record<string, string> = {
  display: "Screen and Mac stay awake",
  system: "Mac stays awake, screen may sleep",
  lid_closed: "Awake with the lid closed",
};

const STAY_AWAKE_OPTIONS: { title: string; minutes?: number; icon: Image.ImageLike }[] = [
  { title: "Stay Awake for 30 Minutes", minutes: 30, icon: tinted(Icon.Clock) },
  { title: "Stay Awake for 1 Hour", minutes: 60, icon: tinted(Icon.Clock) },
  { title: "Stay Awake for 2 Hours", minutes: 120, icon: tinted(Icon.Clock) },
  { title: "Stay Awake Until Stopped", icon: tinted(Icon.Bolt) },
];

// MARK: - The view

function TimersView() {
  const {
    data: sample,
    isLoading,
    error,
    revalidate,
  } = useCachedPromise(fetchStatus, [], {
    keepPreviousData: true,
    onError: (error) => showDroppyFailure(error),
  });
  useLiveRefresh(revalidate, REFRESH_MS, true, isLoading);
  const now = useNow();

  /**
   * Refreshing and opening Droppy, after `lead` actions of a row's own.
   * Raycast binds Return and Command-Return to the first two actions, so an
   * action in those slots takes no shortcut of its own.
   */
  const commonSection = (lead: number) => (
    <ActionPanel.Section>
      <Action
        title="Refresh"
        icon={Icon.ArrowClockwise}
        shortcut={lead >= 2 ? Keyboard.Shortcut.Common.Refresh : undefined}
        onAction={revalidate}
      />
      <Action
        title="Open Droppy"
        icon={DroppyIcon}
        shortcut={lead >= 1 ? Keyboard.Shortcut.Common.Open : undefined}
        onAction={() => openDroppy()}
      />
    </ActionPanel.Section>
  );
  /** Stops a running timer or Stay Awake; Command-Period, the Mac's stop key, once it is past the first two slots. */
  const stopShortcut = (slot: number): Keyboard.Shortcut | undefined =>
    slot >= 2 ? { modifiers: ["cmd"], key: "." } : undefined;

  async function act(name: string, labels: { working: string; done: string }) {
    await withToast(labels, () => tool(name));
    revalidate();
  }

  async function start(name: string, args: Record<string, unknown>, labels: { working: string; done: string }) {
    await startReplacing(name, args, labels);
    revalidate();
  }

  if (!sample) {
    return (
      <List isLoading={isLoading} searchBarPlaceholder="Search timers and Stay Awake">
        {error ? <LoadFailure error={error} onRetry={revalidate} title="Couldn't Read Droppy's Timers" /> : null}
      </List>
    );
  }

  const { pomodoro, stay_awake: stayAwake } = sample.status;
  const clock = sample.status.apple_clock_timer ?? undefined;
  const dt = elapsedSince(sample, now);
  const sections = pomodoro.sections ?? [];
  const focusSection = sections.find((section) => section.kind === "focus");
  const breakSection = sections.find((section) => section.kind === "break");

  // MARK: Running

  let runningItem: ReactNode = null;
  if (pomodoro.available && pomodoro.active) {
    const kind = kindLabel(pomodoro);
    const isStopwatch = pomodoro.run_mode === "stopwatch";
    const paused = pomodoro.paused === true;
    const moved = paused ? 0 : dt;
    let display: string;
    let overtime = false;
    if (isStopwatch) {
      display = formatDuration((pomodoro.elapsed_seconds ?? 0) + moved);
    } else if (pomodoro.overtime) {
      overtime = true;
      display = `+${formatDuration((pomodoro.overtime_seconds ?? 0) + moved)}`;
    } else {
      const left = (pomodoro.remaining_seconds ?? 0) - moved;
      overtime = left < 0;
      display = overtime ? `+${formatDuration(-left)}` : formatDuration(left);
    }
    const endsAt =
      !isStopwatch && !paused && !overtime
        ? new Date(sample.fetchedAt + (pomodoro.remaining_seconds ?? 0) * 1000)
        : undefined;
    const title = isStopwatch ? "Stopwatch" : (pomodoro.section ?? kind);
    const noun = isStopwatch ? "Stopwatch" : "Timer";
    const accessories: List.Item.Accessory[] = [];
    if (endsAt) accessories.push({ text: `Ends ${formatClock(endsAt)}`, tooltip: "When it ends" });
    if (paused) accessories.push({ tag: { value: "Paused", color: Muted } });
    accessories.push({
      tag: { value: display, color: overtime ? Color.Orange : paused ? Muted : DroppyBlue },
      tooltip: overtime ? "Over time" : isStopwatch ? "Elapsed" : "Remaining",
    });
    runningItem = (
      <List.Item
        id="running"
        title={title}
        subtitle={title === kind ? (isStopwatch ? undefined : "Pomodoro") : kind}
        icon={kindIcon(kind)}
        keywords={[kind, "running"]}
        accessories={accessories}
        actions={
          <ActionPanel>
            <ActionPanel.Section>
              {paused ? (
                <Action
                  title={`Resume ${noun}`}
                  icon={Icon.Play}
                  onAction={() =>
                    act("timer_resume", { working: "Resuming…", done: `Resumed the ${noun.toLowerCase()}` })
                  }
                />
              ) : (
                <Action
                  title={`Pause ${noun}`}
                  icon={Icon.Pause}
                  onAction={() => act("timer_pause", { working: "Pausing…", done: `Paused the ${noun.toLowerCase()}` })}
                />
              )}
              <Action
                title={`Stop ${noun}`}
                icon={Icon.Stop}
                shortcut={stopShortcut(1)}
                onAction={() => act("timer_stop", { working: "Stopping…", done: `Stopped the ${noun.toLowerCase()}` })}
              />
              {!isStopwatch && (
                <Action
                  title={pomodoro.kind === "break" ? "Skip to Focus" : "Skip to Break"}
                  icon={pomodoro.kind === "break" ? Icon.BullsEye : Icon.Mug}
                  shortcut={{ modifiers: ["cmd", "shift"], key: "arrowRight" }}
                  onAction={() =>
                    act("pomodoro_skip", {
                      working: "Skipping…",
                      done: pomodoro.kind === "break" ? "Focus started" : "Break started",
                    })
                  }
                />
              )}
            </ActionPanel.Section>
            {commonSection(2)}
          </ActionPanel>
        }
      />
    );
  }

  let clockItem: ReactNode = null;
  if (clock) {
    const left = Math.max(0, clock.remaining_seconds - dt);
    clockItem = (
      <List.Item
        id="apple-clock"
        title={clock.title || "Clock Timer"}
        subtitle="Clock App"
        icon={tinted(Icon.Alarm)}
        keywords={["clock", "apple"]}
        accessories={[
          {
            icon: { source: Icon.Lock, tintColor: Color.SecondaryText },
            tooltip: "Read only: control it in the Clock app",
          },
          { tag: { value: formatDuration(left), color: DroppyBlue }, tooltip: "Remaining" },
        ]}
        actions={
          <ActionPanel>
            <Action.Open title="Open Clock" icon={Icon.Alarm} target="/System/Applications/Clock.app" />
            {commonSection(1)}
          </ActionPanel>
        }
      />
    );
  }

  // MARK: Start

  const startTimerAction = (
    <Action.Push title="Start Timer" icon={Icon.Hourglass} target={<StartTimerList onStarted={revalidate} />} />
  );

  function phaseItem(phase: "focus" | "break", section: PomodoroSection | undefined) {
    const label = phase === "focus" ? "Focus" : "Break";
    const presets = [...new Set(section?.presets_minutes ?? [])].sort((a, b) => a - b);
    const labels = (minutes?: number) => ({
      working: `Starting ${label.toLowerCase()}…`,
      done: minutes ? `${label} started: ${formatMinutes(minutes)}` : `${label} started`,
    });
    return (
      <List.Item
        id={`start-${phase}`}
        title={`Start ${label}`}
        subtitle={section && section.name !== label ? section.name : undefined}
        icon={tinted(phase === "focus" ? Icon.BullsEye : Icon.Mug)}
        keywords={["pomodoro", phase]}
        accessories={section ? [{ text: formatMinutes(section.minutes), tooltip: "Your usual length" }] : []}
        actions={
          <ActionPanel>
            <ActionPanel.Section>
              <Action
                title={`Start ${label}`}
                icon={Icon.Play}
                onAction={() => start("pomodoro_start", { phase }, labels(section?.minutes))}
              />
              {presets.length > 0 && (
                <ActionPanel.Submenu title="Choose Length" icon={Icon.Clock}>
                  {presets.map((minutes) => (
                    <Action
                      key={minutes}
                      title={lengthTitle(minutes)}
                      onAction={() => start("pomodoro_start", { phase, minutes }, labels(minutes))}
                    />
                  ))}
                </ActionPanel.Submenu>
              )}
              {startTimerAction}
            </ActionPanel.Section>
            {commonSection(2)}
          </ActionPanel>
        }
      />
    );
  }

  const startItems = pomodoro.available ? (
    <>
      <List.Item
        id="start-timer"
        title="Start Timer"
        subtitle="Pick a length"
        icon={tinted(Icon.Hourglass)}
        keywords={["countdown", "minutes"]}
        actions={
          <ActionPanel>
            <ActionPanel.Section>{startTimerAction}</ActionPanel.Section>
            {commonSection(1)}
          </ActionPanel>
        }
      />
      {phaseItem("focus", focusSection)}
      {phaseItem("break", breakSection)}
      <List.Item
        id="start-stopwatch"
        title="Start Stopwatch"
        icon={tinted(Icon.Stopwatch)}
        keywords={["count up"]}
        actions={
          <ActionPanel>
            <ActionPanel.Section>
              <Action
                title="Start Stopwatch"
                icon={Icon.Play}
                onAction={() =>
                  start("stopwatch_start", {}, { working: "Starting stopwatch…", done: "Stopwatch started" })
                }
              />
            </ActionPanel.Section>
            {commonSection(1)}
          </ActionPanel>
        }
      />
    </>
  ) : (
    <List.Item
      id="pomodoro-off"
      title="Pomodoro Is Off"
      subtitle="Turn it on in Droppy's Droplet Store to start timers"
      icon={Glyph.warning}
      actions={
        <ActionPanel>
          <Action
            title="Open Pomodoro in Droplet Store"
            icon={DroppyIcon}
            onAction={() => openDroppyLink("store/pomodoro")}
          />
          <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={revalidate} />
        </ActionPanel>
      }
    />
  );

  // MARK: Stay Awake

  const stayAwakeStart = (option: (typeof STAY_AWAKE_OPTIONS)[number]) => (
    <Action
      key={option.title}
      title={option.title}
      icon={option.icon}
      onAction={() =>
        start("stay_awake_start", option.minutes ? { minutes: option.minutes } : {}, {
          working: "Turning on Stay Awake…",
          done: option.minutes ? `Your Mac stays awake for ${formatMinutes(option.minutes)}` : "Your Mac stays awake",
        })
      }
    />
  );
  const stopStayAwake = (slot: number) => (
    <Action
      title="Stop Stay Awake"
      icon={Icon.Stop}
      shortcut={stopShortcut(slot)}
      onAction={() => act("stay_awake_stop", { working: "Turning off Stay Awake…", done: "Stay Awake is off" })}
    />
  );

  let stayAwakeItems: ReactNode;
  if (!stayAwake.available) {
    stayAwakeItems = (
      <List.Item
        id="stay-awake-off"
        title="Stay Awake Is Off in Droppy"
        subtitle="Turn it on in Droppy's Droplet Store"
        icon={Glyph.warning}
        actions={
          <ActionPanel>
            <Action
              title="Open Stay Awake in Droplet Store"
              icon={DroppyIcon}
              onAction={() => openDroppyLink("store/caffeine")}
            />
            <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={revalidate} />
          </ActionPanel>
        }
      />
    );
  } else {
    const timed = stayAwake.active && stayAwake.duration === "timed";
    const left = timed ? Math.max(0, (stayAwake.remaining_seconds ?? 0) - dt) : 0;
    const endsAt = timed ? new Date(sample.fetchedAt + (stayAwake.remaining_seconds ?? 0) * 1000) : undefined;
    const stateAccessories: List.Item.Accessory[] = [];
    if (stayAwake.lid_closed_held_by_another_app) {
      stateAccessories.push({
        icon: Glyph.warning,
        tooltip: "Another app also keeps your Mac awake with the lid closed",
      });
    }
    if (stayAwake.active && stayAwake.automatic) stateAccessories.push({ tag: { value: "Automatic", color: Muted } });
    if (timed) {
      stateAccessories.push({ text: `Ends ${formatClock(endsAt)}` });
      stateAccessories.push({ tag: { value: formatDuration(left), color: DroppyBlue }, tooltip: "Remaining" });
    } else if (stayAwake.active) {
      stateAccessories.push({ tag: { value: "Until Stopped", color: DroppyBlue } });
    }
    stayAwakeItems = (
      <>
        <List.Item
          id="stay-awake-state"
          title={stayAwake.active ? "Your Mac Stays Awake" : "Stay Awake Is Off"}
          subtitle={
            stayAwake.active
              ? (stayAwake.reason ?? (stayAwake.mode ? STAY_AWAKE_MODES[stayAwake.mode] : undefined))
              : "Your Mac sleeps normally"
          }
          icon={stayAwake.active ? tinted(Icon.Bolt) : { source: Icon.Moon, tintColor: Muted }}
          keywords={["caffeinate", "awake", "sleep"]}
          accessories={stateAccessories}
          actions={
            <ActionPanel>
              <ActionPanel.Section>
                {stayAwake.active ? stopStayAwake(0) : stayAwakeStart(STAY_AWAKE_OPTIONS[3])}
                {stayAwake.active && STAY_AWAKE_OPTIONS.map(stayAwakeStart)}
                {!stayAwake.active && STAY_AWAKE_OPTIONS.slice(0, 3).map(stayAwakeStart)}
              </ActionPanel.Section>
              {commonSection(4)}
            </ActionPanel>
          }
        />
        {STAY_AWAKE_OPTIONS.map((option) => (
          <List.Item
            key={option.title}
            id={`stay-awake-${option.minutes ?? "until-stopped"}`}
            title={option.title}
            icon={option.icon}
            keywords={["caffeinate", "awake"]}
            actions={
              <ActionPanel>
                <ActionPanel.Section>
                  {stayAwakeStart(option)}
                  {stayAwake.active && stopStayAwake(1)}
                </ActionPanel.Section>
                {commonSection(stayAwake.active ? 2 : 1)}
              </ActionPanel>
            }
          />
        ))}
      </>
    );
  }

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Search timers and Stay Awake">
      {(runningItem || clockItem) && (
        <List.Section title="Running">
          {runningItem}
          {clockItem}
        </List.Section>
      )}
      <List.Section title="Start">{startItems}</List.Section>
      <List.Section title="Stay Awake">{stayAwakeItems}</List.Section>
    </List>
  );
}

// MARK: - Start Timer

function parseMinutes(text: string): number | undefined {
  const match = /^\s*(\d+)\s*(m|min|mins|minutes?)?\s*$/i.exec(text);
  return match ? Number(match[1]) : undefined;
}

function StartTimerList({ onStarted }: { onStarted: () => void }) {
  const { pop } = useNavigation();
  const [searchText, setSearchText] = useState("");
  const typed = parseMinutes(searchText);
  const typedValid = typed !== undefined && typed >= MIN_MINUTES && typed <= MAX_MINUTES;
  const query = searchText.trim().toLowerCase();
  const lengths = COMMON_LENGTHS.filter((minutes) => {
    if (!query) return true;
    if (typed !== undefined) return String(minutes).startsWith(String(typed)) && minutes !== typed;
    return lengthTitle(minutes).toLowerCase().includes(query);
  });

  async function startTimer(minutes: number) {
    const started = await startReplacing(
      "timer_start",
      { minutes },
      { working: "Starting timer…", done: `Timer started: ${formatMinutes(minutes)}` },
    );
    if (started) {
      onStarted();
      pop();
    }
  }

  const item = (minutes: number, title: string, id: string) => (
    <List.Item
      key={id}
      id={id}
      title={title}
      icon={tinted(Icon.Hourglass)}
      accessories={minutes >= 60 ? [{ text: formatMinutes(minutes) }] : []}
      actions={
        <ActionPanel>
          <Action title="Start Timer" icon={Icon.Play} onAction={() => startTimer(minutes)} />
        </ActionPanel>
      }
    />
  );

  return (
    <List
      navigationTitle="Start Timer"
      searchBarPlaceholder="Type minutes, or pick a length"
      searchText={searchText}
      onSearchTextChange={setSearchText}
      filtering={false}
    >
      {typed !== undefined && (
        <List.Section title="Your Length">
          {typedValid ? (
            item(typed, `Start ${typed}-Minute Timer`, `typed-${typed}`)
          ) : (
            <List.Item
              id="typed-out-of-range"
              title={`Timers Run ${MIN_MINUTES} to ${MAX_MINUTES} Minutes`}
              subtitle="Type a whole number of minutes, up to 8 hours"
              icon={Glyph.warning}
            />
          )}
        </List.Section>
      )}
      <List.Section title="Common Lengths">
        {lengths.map((minutes) => item(minutes, lengthTitle(minutes), `length-${minutes}`))}
      </List.Section>
      <List.EmptyView
        icon={DroppyIcon}
        title="Type a Number of Minutes"
        description={`Droppy timers run ${MIN_MINUTES} to ${MAX_MINUTES} minutes.`}
      />
    </List>
  );
}

export default function Command() {
  return (
    <DroppyGate scopes={["timers"]} kind="list">
      <TimersView />
    </DroppyGate>
  );
}
