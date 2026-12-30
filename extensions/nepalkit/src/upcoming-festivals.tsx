import { Action, ActionPanel, Color, Icon, List } from "@raycast/api";
import { format, today } from "nepalkit";
import {
  formatBikramSambat,
  formatGregorian,
  formatInNepali,
  formatShortGregorian,
  ifValid,
  relativeDay,
  upcomingFestivals,
} from "./dates.ts";
import { OpenInNepalKit, useNepalKit } from "./open-in-nepalkit.tsx";

export default function UpcomingFestivals() {
  const app = useNepalKit();
  const now = ifValid(() => today());
  const festivals = now ? upcomingFestivals(now) : [];

  return (
    <List searchBarPlaceholder="Search festivals in English or Nepali">
      <List.EmptyView
        icon={Icon.Calendar}
        title="No Upcoming Festivals"
        description="Update the extension if this year's festivals are missing."
      />
      {festivals.map(({ date, en, ne, daysAway, isPublicHoliday }) => (
        <List.Item
          key={`${format(date)} ${en}`}
          title={en}
          subtitle={ne}
          keywords={ne.split(" ")}
          accessories={[
            ...(isPublicHoliday ? [{ tag: { value: "Public Holiday", color: Color.Red } }] : []),
            {
              text: `${format(date, { year: false })} · ${formatShortGregorian(date)}`,
              tooltip: formatGregorian(date),
            },
            { text: relativeDay(daysAway) },
          ]}
          actions={
            <ActionPanel>
              <Action.CopyToClipboard title="Copy Nepali Date" content={formatBikramSambat(date)} />
              <Action.CopyToClipboard title="Copy Gregorian Date" content={formatGregorian(date)} />
              <Action.CopyToClipboard title="Copy in Nepali Script" content={formatInNepali(date)} />
              <Action.Paste title="Paste Nepali Date" content={formatBikramSambat(date)} />
              <OpenInNepalKit app={app} date={date} />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
