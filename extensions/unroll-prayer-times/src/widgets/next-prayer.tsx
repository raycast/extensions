import { Action, ActionPanel, Icon, LaunchType, Widget, launchCommand, openExtensionPreferences } from "@raycast/api";

import { COLORS, NAMES, UNROLL_URL } from "../lib/brand";
import { errorText, usePrayerData, useNow } from "../lib/data";
import { clock } from "../lib/format";
import { whereNow } from "../lib/schedule";
import { dayText } from "../lib/text";

export default function NextPrayerWidget() {
  const { data, isLoading, error, revalidate } = usePrayerData();
  const now = useNow(data?.days);
  const where = data ? whereNow(data.days, now) : undefined;
  const next = where?.next;
  const current = where?.current;

  const title = next ? NAMES[next.name] : "Next Prayer";
  const subtitle =
    next && data
      ? next.name === "sunrise"
        ? `Fajr ends at ${clock(next.iso)}`
        : `${clock(next.iso)} in ${data.place.name}`
      : undefined;
  const empty = error ? errorText(error) : { title: "No prayer times yet", subtitle: "They load when you're online" };

  return (
    <Widget.Timer
      isLoading={isLoading}
      title={title}
      subtitle={subtitle}
      endsAt={next?.at}
      duration={next && current ? next.at.getTime() - current.at.getTime() : undefined}
      color={next ? COLORS[next.name] : undefined}
      actions={
        <ActionPanel>
          <Action
            title="Show Prayer Times"
            icon={Icon.List}
            onAction={() => launchCommand({ name: "prayer-times", type: LaunchType.UserInitiated })}
          />
          {data && where?.today && (
            <Action.CopyToClipboard title="Copy Today's Times" content={dayText(where.today, data.place)} />
          )}
          <Action title="Reload" icon={Icon.ArrowClockwise} onAction={revalidate} />
          <Action title="Change City" icon={Icon.Pin} onAction={openExtensionPreferences} />
          <Action.OpenInBrowser title="Get Unroll for iPhone" icon={Icon.Mobile} url={UNROLL_URL} />
        </ActionPanel>
      }
    >
      <Widget.EmptyState title={empty.title} subtitle={empty.subtitle} />
    </Widget.Timer>
  );
}
