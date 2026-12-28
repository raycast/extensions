import { useEffect, useState } from "react";
import type { ComponentProps, ComponentType } from "react";
import { Form, ActionPanel, Action, Toast, popToRoot, Icon, LocalStorage, LaunchProps } from "@raycast/api";
import ampStart from "./amp-start";
import { formatDateTime, getSessionTime, parseDuration } from "./session-time";

/** Next whole minute; used as DatePicker `min` so only future times are valid (and built-in "Now" is typically omitted). */
function getMinimumUntilDate(): Date {
  const d = new Date();
  d.setMinutes(d.getMinutes() + 1, 0, 0);
  return d;
}

type DatePickerWithMinProps = ComponentProps<typeof Form.DatePicker> & { min?: Date };

const DatePickerWithMin = Form.DatePicker as ComponentType<DatePickerWithMinProps>;

enum Intervals {
  minutes = "minutes",
  hours = "hours",
}

enum DefaultDuration {
  minutes = "30",
  hours = "1",
}

enum SessionType {
  duration = "duration",
  time = "time",
}

const DURATION_STORAGE_KEY = "configure-session-duration";
const INTERVAL_STORAGE_KEY = "configure-session-interval";

export default function SessionWithDuration({
  launchContext,
}: LaunchProps<{ launchContext: { fromWidget: boolean } }>) {
  // One-off widget edits must not change the standalone command's saved form.
  const fromWidget = launchContext?.fromWidget === true;
  const [sessionType, setSessionType] = useState<SessionType>(SessionType.duration);
  const [interval, setDurationUnit] = useState<keyof typeof Intervals>(Intervals.minutes);
  const [duration, setDuration] = useState<string>(DefaultDuration.minutes);
  const [target, setTarget] = useState<Date | null>(null);
  const [targetError, setTargetError] = useState<string | undefined>();
  const [earliestTarget, setEarliestTarget] = useState(getMinimumUntilDate);
  const [isLoadingDefaults, setIsLoadingDefaults] = useState(!fromWidget);

  useEffect(() => {
    if (fromWidget) return;
    let isMounted = true;

    async function loadStoredDuration() {
      try {
        const [storedDuration, storedInterval] = await Promise.all([
          LocalStorage.getItem<string>(DURATION_STORAGE_KEY),
          LocalStorage.getItem<string>(INTERVAL_STORAGE_KEY),
        ]);

        if (!isMounted) return;

        if (storedDuration !== undefined) {
          setDuration(storedDuration);
        }
        if (storedInterval === Intervals.minutes || storedInterval === Intervals.hours) {
          setDurationUnit(storedInterval);
        }
      } catch {
        // Keep the built-in defaults when local storage is unavailable.
      } finally {
        if (isMounted) setIsLoadingDefaults(false);
      }
    }

    void loadStoredDuration();
    return () => {
      isMounted = false;
    };
  }, [fromWidget]);

  useEffect(() => {
    if (sessionType !== SessionType.time) return;

    const refreshEarliestTarget = () => setEarliestTarget(getMinimumUntilDate());
    refreshEarliestTarget();
    const intervalId = setInterval(refreshEarliestTarget, 60_000);

    return () => clearInterval(intervalId);
  }, [sessionType]);

  function validateTarget(value: Date | null) {
    const parsed = value ? getSessionTime(value) : undefined;
    setTargetError(parsed ? undefined : "Choose a future date and time.");
    return parsed;
  }

  const parsedTime = target ? getSessionTime(target) : undefined;
  const timeInfo = parsedTime
    ? `Starts a session until ${formatDateTime(parsedTime.target)}.`
    : "Choose a future date and time.";

  const toast = new Toast({
    title: "Starting New Session",
    style: Toast.Style.Animated,
  });

  async function submit() {
    toast.show();

    if (sessionType === SessionType.time) {
      const parsed = validateTarget(target);
      if (!parsed) {
        toast.title = "Failed to initialize a session.";
        toast.message = "Choose a future date and time.";
        toast.style = Toast.Style.Failure;
        return;
      }

      const started = await ampStart({ duration: parsed.durationMinutes, interval: Intervals.minutes });
      if (started) popToRoot();
      return;
    }

    if (!fromWidget && !duration.trim()) {
      if (await ampStart()) popToRoot();
      return;
    }

    const convertedDuration = parseDuration(duration, interval);
    if (convertedDuration === undefined) {
      toast.title = "Failed to initialize a session.";
      toast.message = `Enter a positive whole number of ${interval}.`;
      toast.style = Toast.Style.Failure;
      return;
    }

    const started = await ampStart({ duration: convertedDuration, interval });
    if (started) popToRoot();
  }

  function handleChangeDuration(newInterval: keyof typeof Intervals) {
    if (interval !== newInterval) {
      setDurationUnit(newInterval);
      if (!fromWidget) void LocalStorage.setItem(INTERVAL_STORAGE_KEY, newInterval);
    }
  }

  return (
    <Form
      isLoading={isLoadingDefaults}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Start Session" onSubmit={submit} icon={Icon.List} />
          {sessionType === SessionType.duration ? (
            <>
              <Action
                title="Select Hours"
                onAction={() => handleChangeDuration(Intervals.hours)}
                shortcut={{ key: "h", modifiers: ["cmd"] }}
                icon={Icon.Clock}
              />
              <Action
                title="Select Minutes"
                onAction={() => handleChangeDuration(Intervals.minutes)}
                shortcut={{ key: "m", modifiers: ["cmd"] }}
                icon={Icon.Clock}
              />
            </>
          ) : null}
        </ActionPanel>
      }
      navigationTitle="Configure Session"
    >
      <Form.Dropdown
        id="sessionType"
        title="Session Type"
        value={sessionType}
        storeValue={!fromWidget}
        onChange={(value) => setSessionType(value as SessionType)}
      >
        <Form.Dropdown.Item value={SessionType.duration} title="For Duration" />
        <Form.Dropdown.Item value={SessionType.time} title="Until Time" />
      </Form.Dropdown>
      {sessionType === SessionType.duration ? (
        <>
          <Form.TextField
            id="duration"
            title={`Duration (in ${interval})`}
            info={`Sets the session duration based on the unit selected.\n\nCurrent: ${duration} ${
              duration === "1" ? interval.substring(0, interval.length - 1) : interval
            }`}
            value={duration}
            onChange={(value) => {
              setDuration(value);
              if (!fromWidget) void LocalStorage.setItem(DURATION_STORAGE_KEY, value);
            }}
          />
          <Form.Dropdown
            id="interval"
            title="Unit"
            value={interval}
            info="Select whether the duration should be in minutes or hours. The entered duration is preserved when switching units."
            onChange={(value) => handleChangeDuration(value as keyof typeof Intervals)}
          >
            <Form.Dropdown.Item value="minutes" title="minutes" />
            <Form.Dropdown.Item value="hours" title="hours" />
          </Form.Dropdown>
        </>
      ) : sessionType === SessionType.time ? (
        <DatePickerWithMin
          id="target"
          title="Until"
          value={target}
          type={Form.DatePicker.Type.DateTime}
          min={earliestTarget}
          info={timeInfo}
          error={targetError}
          onChange={(value) => {
            setTarget(value);
            validateTarget(value);
          }}
          onBlur={(event) => validateTarget(event.target.value ?? null)}
        />
      ) : null}
    </Form>
  );
}
