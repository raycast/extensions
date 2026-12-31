import { Action, ActionPanel, Color, Icon, Widget } from "@raycast/api";
import { useRef } from "react";
import { useSoundBar } from "../lib/live";
import { tint } from "../lib/look";
import { rememberSleep, sleepLength, sleepWords } from "../lib/soundbar";
import { Status } from "../lib/types";
import { RetryAction, actor, emptyFor } from "../lib/widget";

const MINUTES = [15, 30, 45, 60, 90];

/** SoundBar's sleep timer counting down to when every app has faded out, and a timer a click away. */
export default function SleepTimerWidget() {
  const { data, error, isLoading, isStale, answeredAt, revalidate } = useSoundBar<Status>(["status"], 5_000);
  // A reading from before this launch, or kept after a failed read, has no moment of its own here.
  const opened = useRef(Date.now());
  const act = actor(revalidate);
  const left = data?.sleep_timer_minutes_left ?? null;
  // SoundBar counts in whole minutes. The end is worked out from when SoundBar said it, once, and
  // kept, so the card's seconds run smoothly; it is worked out again only when SoundBar's count has
  // moved away from it. A stale reading stops the clock where it was, rather than counting on from it.
  const said = answeredAt ?? opened.current;
  const ends = useRef<number>(undefined);
  // Whether the end kept came from a current reading: the first current one replaces an end worked
  // out from a kept reading, however close the two are.
  const endsCurrent = useRef(false);
  if (left === null) {
    ends.current = undefined;
    endsCurrent.current = false;
  } else {
    const fresh = said + left * 60_000;
    const firstCurrent = !isStale && !endsCurrent.current;
    if (ends.current === undefined || firstCurrent || Math.abs(fresh - ends.current) > 90_000) {
      ends.current = fresh;
      endsCurrent.current = !isStale;
    }
  }
  const empty = (!data && emptyFor(error)) || {
    title: "No sleep timer",
    subtitle: "Start one and every app fades out",
  };
  return (
    <Widget.Timer
      isLoading={isLoading}
      title="Sleep Timer"
      subtitle={isStale ? "Last reading: SoundBar isn’t answering" : "Every app fades out, then mutes"}
      endsAt={ends.current}
      duration={ends.current === undefined ? undefined : sleepLength(ends.current)}
      pausedAt={isStale && ends.current !== undefined ? said : undefined}
      color={isStale ? Color.SecondaryText : tint()}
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
