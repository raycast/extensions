import { Action, ActionPanel, Icon, LaunchType, LocalStorage, Widget, launchCommand } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useEffect } from "react";
import { CountdownDate } from "../types/types";
import { LocalStorageKey } from "../utils/constants";
async function readCountdowns() {
  const raw = await LocalStorage.getItem<string>(LocalStorageKey.COUNTDOWN_DATE_KEY);
  const entries: unknown = raw ? JSON.parse(raw) : [];
  if (!Array.isArray(entries)) throw new Error("Couldn't read saved countdown dates");
  const now = new Date();
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  return (entries as CountdownDate[])
    .filter((item) => item && typeof item.title === "string" && Number.isFinite(item.date))
    .sort((a, b) => a.date - b.date)
    .map((item) => {
      const date = new Date(item.date);
      const day = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
      return { ...item, remaining: day - today };
    });
}
export default function CountdownsWidget() {
  const {
    data: cachedData,
    isLoading,
    error,
    revalidate,
  } = useCachedPromise(readCountdowns, [], { onError: () => {} });
  const data = error ? undefined : cachedData;
  useEffect(() => {
    const timer = setInterval(() => void revalidate(), 60_000);
    return () => clearInterval(timer);
  }, [revalidate]);
  const entries = (data ?? []).filter((item) => item.remaining >= 0).slice(0, 8);
  const open = () => launchCommand({ name: "life-progress", type: LaunchType.UserInitiated });
  return (
    <Widget.List
      layout="rows"
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <Action title="Manage Countdown Dates" icon={Icon.Calendar} onAction={open} />
          <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={revalidate} />
        </ActionPanel>
      }
    >
      <Widget.EmptyState
        title={error ? "Couldn't load countdowns" : "No upcoming countdowns"}
        subtitle={error?.message ?? "Add a trip, event or goal date in Life Progress"}
      />
      {!error &&
        entries.map((item) => (
          <Widget.List.Item
            key={item.id}
            id={item.id}
            title={item.title}
            subtitle={new Date(item.date).toLocaleDateString()}
            icon={Icon.Calendar}
            accessories={[{ text: item.remaining === 0 ? "Today" : `${item.remaining / 86_400_000} days` }]}
            actions={
              <ActionPanel>
                <Action title="Manage Countdown Dates" icon={Icon.Calendar} onAction={open} />
                <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={revalidate} />
              </ActionPanel>
            }
          />
        ))}
    </Widget.List>
  );
}
