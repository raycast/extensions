import { Action, ActionPanel, Icon, launchCommand, LaunchType } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useEffect } from "react";
import { Monitor, monitors } from "../api";
import { AccessError, changes, storedToken } from "../oauth";
import { Settings, settingsFor, settingsKey, WidgetName } from "../utils/widget-data";

export function useWidget<T>(
  name: WidgetName,
  load: (sites: Monitor[], settings: Settings, signal: AbortSignal, token: string) => Promise<T>,
) {
  const interval = name === "open-issues" ? 60000 : 300000;
  const { data, error, isLoading, revalidate } = usePromise(
    async () => {
      const token = await storedToken();
      const signal = AbortSignal.timeout(25000);
      const { sites, connection } = await monitors(token, signal);
      const settings = await settingsFor(name, connection);
      const result = await load(sites, settings, signal, token);
      if (token !== (await storedToken())) throw new AccessError();
      return { time: Date.now(), key: settingsKey(name, connection), result };
    },
    [],
    { onError: () => {} },
  );

  useEffect(() => {
    const timer = setInterval(revalidate, interval);
    const unsubscribe = changes.subscribe((changed) => {
      if (changed === "connection" || changed === data?.key) void revalidate();
    });
    return () => {
      unsubscribe();
      clearInterval(timer);
    };
  }, [data?.key, interval, revalidate]);

  const search = () => launchCommand({ name: "index", type: LaunchType.UserInitiated });
  const choose = () =>
    launchCommand({ name: "choose-sites", type: LaunchType.UserInitiated, context: { widget: name } });
  const actions = (
    <ActionPanel>
      {error instanceof AccessError && <Action title="Connect to Oh Dear" icon={Icon.Link} onAction={search} />}
      {error && <Action title="Retry" icon={Icon.ArrowClockwise} onAction={revalidate} />}
      {!error && name === "open-issues" && <Action title="Search Monitors" icon={Icon.List} onAction={search} />}
      <Action title="Choose Sites" icon={Icon.Gear} onAction={choose} />
      {!error && <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={revalidate} />}
    </ActionPanel>
  );
  const time = data?.time;
  const updated = time ? new Date(time).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : undefined;
  const failure =
    error instanceof AccessError
      ? { title: "Connect to Oh Dear", subtitle: "Open the action panel to connect" }
      : error
        ? { title: "Couldn’t refresh", subtitle: updated ? `Last update at ${updated}` : "Retry from the action panel" }
        : undefined;
  return { result: error || isLoading ? undefined : data?.result, isLoading, failure, actions, updated };
}
