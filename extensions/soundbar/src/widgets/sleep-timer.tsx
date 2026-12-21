import { Action, ActionPanel, Icon, Widget } from "@raycast/api";
import { useRef } from "react";
import { useSoundBar } from "../lib/live";
import { tint } from "../lib/look";
import { rememberSleep, sleepLength, sleepWords } from "../lib/soundbar";
import { Status } from "../lib/types";
import { RetryAction, actor, emptyFor } from "../lib/widget";

const MINUTES = [15, 30, 45, 60, 90];

/** SoundBar's sleep timer counting down to when every app has faded out, and a timer a click away. */
export default function SleepTimerWidget() {
  const { data, error, isLoading, revalidate } = useSoundBar<Status>(["status"], 5_000);
  const act = actor(revalidate);
  const left = data?.sleep_timer_minutes_left ?? null;
  // SoundBar counts in whole minutes. The end is worked out once and kept, so the card's seconds
  // run smoothly; it is worked out again only when SoundBar's count has moved away from it.
  const ends = useRef<number>(undefined);
  if (left === null) ends.current = undefined;
  else {
    const fresh = Date.now() + left * 60_000;
    if (ends.current === undefined || Math.abs(fresh - ends.current) > 90_000) ends.current = fresh;
  }
  const empty = (!data && emptyFor(error)) || {
    title: "No sleep timer",
    subtitle: "Start one and every app fades out",
  };
  return (
    <Widget.Timer
      isLoading={isLoading}
      title="Sleep Timer"
      subtitle="Every app fades out, then mutes"
      endsAt={ends.current}
      duration={ends.current === undefined ? undefined : sleepLength(ends.current)}
      color={tint()}
      actions={
        <ActionPanel>
          {left !== null && (
            <Action
              title="Cancel Sleep Timer"
              icon={Icon.XMarkCircle}
              onAction={async () => (await act(sleepWords("off"))) && rememberSleep("off")}
            />
          )}
          {MINUTES.map((minutes) => (
            <Action
              key={minutes}
              title={`${minutes} Minutes`}
              icon={Icon.Clock}
              onAction={async () => (await act(sleepWords(minutes))) && rememberSleep(minutes)}
            />
          ))}
          <RetryAction onRetry={revalidate} />
        </ActionPanel>
      }
    >
      <Widget.EmptyState title={empty.title} subtitle={empty.subtitle} />
    </Widget.Timer>
  );
}
