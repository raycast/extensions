import { Action, ActionPanel, Icon, LaunchType, Widget, launchCommand, openExtensionPreferences } from "@raycast/api";

import { COLORS, NAMES, UNROLL_URL, eventIcon } from "../lib/brand";
import { errorText, usePrayerData, useNow } from "../lib/data";
import { clock, countdown } from "../lib/format";
import { moments, whereNow } from "../lib/schedule";
import { dayText } from "../lib/text";

export default function PrayerTimesWidget() {
  const { data, isLoading, error, revalidate } = usePrayerData();
  const now = useNow(data?.days, 60000);
  const where = data ? whereNow(data.days, now) : undefined;

  // Six times from the one that is on now, so a narrow card still shows what comes next.
  const all = data ? moments(data.days) : [];
  // Between sunrise and Dhuhr no prayer is on, so the list starts at Dhuhr.
  const first = where?.current?.name === "sunrise" ? where.next : (where?.current ?? where?.next);
  const start = Math.max(
    0,
    all.findIndex((m) => m.iso === first?.iso),
  );
  const shown = all.slice(start, start + 6);
  const empty = error ? errorText(error) : { title: "No prayer times yet", subtitle: "They load when you're online" };

  const cardActions = (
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
  );

  return (
    <Widget.List isLoading={isLoading} layout={Widget.List.Layout.Rows} actions={cardActions}>
      <Widget.EmptyState title={empty.title} subtitle={empty.subtitle} />
      {shown.map((m) => {
        const isCurrent = m.iso === where?.current?.iso && m.name !== "sunrise";
        const isTomorrow = where?.today && m.dateKey > where.today.dateKey;
        const isNext = m.iso === where?.next?.iso;
        const subtitle = isCurrent
          ? { value: "Now", color: COLORS[m.name] }
          : isNext
            ? `in ${countdown(m.at.getTime() - now.getTime())}`
            : isTomorrow
              ? "Tomorrow"
              : undefined;
        return (
          <Widget.List.Item
            key={m.iso}
            id={m.iso}
            title={NAMES[m.name]}
            subtitle={subtitle}
            icon={eventIcon(m.name)}
            accessories={[{ text: { value: clock(m.iso), color: isCurrent ? COLORS[m.name] : undefined } }]}
            actions={
              <ActionPanel>
                <Action
                  title="Show Prayer Times"
                  icon={Icon.List}
                  onAction={() => launchCommand({ name: "prayer-times", type: LaunchType.UserInitiated })}
                />
                <Action.CopyToClipboard
                  title={`Copy ${NAMES[m.name]} Time`}
                  content={`${NAMES[m.name]} ${clock(m.iso)}`}
                />
              </ActionPanel>
            }
          />
        );
      })}
    </Widget.List>
  );
}
