import { Action, ActionPanel, Color, Icon, Widget, getPreferenceValues, openCommandPreferences } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import Service from "../service";

const service = new Service();
// A changed or deleted name is held for 37 days before anyone can claim it.
const HOLD_DURATION = 37 * 24 * 60 * 60 * 1000;
const dateFormat = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" });

interface Drop {
  name: string;
  // A timestamp, so the cached value keeps its type.
  availableFrom: number;
}

async function loadDrop(name: string): Promise<Drop | null> {
  if (name !== "") {
    const freeDate = await service.getNameFreeDate(name);
    return freeDate ? { name, availableFrom: freeDate.getTime() } : null;
  }

  const upcoming = (await service.getUpcomingNames()).filter((entry) => entry.availableFrom.getTime() > Date.now());
  const next = upcoming.sort(
    (a, b) => b.popularity - a.popularity || a.availableFrom.getTime() - b.availableFrom.getTime(),
  )[0];
  return next ? { name: next.name, availableFrom: next.availableFrom.getTime() } : null;
}

export default function NameDrop() {
  const name = getPreferenceValues<Preferences.Widgets.NameDrop>().name?.trim() ?? "";
  const {
    data: drop,
    error,
    isLoading,
    revalidate,
  } = useCachedPromise(loadDrop, [name], { keepPreviousData: true, onError: () => undefined });
  const isAvailable = drop ? drop.availableFrom <= Date.now() : false;
  const emptyState = error
    ? { title: "Couldn't load name", subtitle: "Check your connection and try again" }
    : name !== ""
      ? { title: `${name} isn't dropping`, subtitle: "The name is taken or was never registered" }
      : { title: "No upcoming names", subtitle: "Names that become available appear here" };

  return (
    <Widget.Timer
      isLoading={isLoading}
      title={drop?.name ?? name}
      subtitle={
        drop ? (isAvailable ? "Available now" : `Available ${dateFormat.format(drop.availableFrom)}`) : undefined
      }
      endsAt={drop?.availableFrom}
      duration={drop ? HOLD_DURATION : undefined}
      color={isAvailable ? Color.Green : undefined}
      actions={
        <ActionPanel>
          {error && <Action title="Retry" icon={Icon.ArrowClockwise} onAction={revalidate} />}
          {drop && <Action.CopyToClipboard title="Copy Name" content={drop.name} />}
          <Action.OpenInBrowser title="Open Names on Laby.net" url="https://laby.net/names" />
          <Action title="Choose Name" icon={Icon.Gear} onAction={openCommandPreferences} />
        </ActionPanel>
      }
    >
      <Widget.EmptyState {...emptyState} />
    </Widget.Timer>
  );
}
