import { Action, ActionPanel, Icon, launchCommand, LaunchType, Widget } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useEffect } from "react";
import { loadStoredPrayerStatus, MALAYSIA_OFFSET_MS } from "../lib/prayer-times";

export default function PrayerCountdown() {
  const { data, isLoading, revalidate } = usePromise(() => loadStoredPrayerStatus({ showErrorToast: false }));
  const next = data?.next;

  useEffect(() => {
    if (!next) return;

    const delay = Math.max(next.time.getTime() - Date.now() + 1000, 1000);
    const timeout = setTimeout(() => void revalidate(), delay);
    return () => clearTimeout(timeout);
  }, [next, revalidate]);

  useEffect(() => {
    let timeout: ReturnType<typeof setTimeout>;
    const scheduleMidnightRefresh = () => {
      const day = 24 * 60 * 60 * 1000;
      const delay = day - ((Date.now() + MALAYSIA_OFFSET_MS) % day) + 1000;
      timeout = setTimeout(() => {
        void revalidate();
        scheduleMidnightRefresh();
      }, delay);
    };
    scheduleMidnightRefresh();
    return () => clearTimeout(timeout);
  }, [revalidate]);

  let title = "Prayer countdown unavailable";
  if (data) title = data.current ? `${data.current.label} · ${data.current.value}` : "No prayer started yet";

  const nextSubtitle = next
    ? `Next: ${next.label} · ${next.value}${data?.isNextTomorrow ? " (tomorrow)" : ""} · ${data?.zoneId}`
    : `Zone ${data?.zoneId ?? "unavailable"}`;

  return (
    <Widget.Timer
      isLoading={isLoading}
      title={title}
      subtitle={nextSubtitle}
      endsAt={next?.time}
      duration={data?.countdownDuration}
      actions={
        <ActionPanel>
          <Action
            title="Open Waktu Solat"
            icon={Icon.Clock}
            onAction={() => launchCommand({ name: "index", type: LaunchType.UserInitiated })}
          />
          <Action title="Reload Prayer Time" icon={Icon.ArrowClockwise} onAction={revalidate} />
        </ActionPanel>
      }
    >
      <Widget.EmptyState title="Prayer time unavailable" subtitle="Open Waktu Solat or reload the widget" />
    </Widget.Timer>
  );
}
