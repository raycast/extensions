import { Action, ActionPanel, Icon, List, openExtensionPreferences } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useMemo } from "react";
import { formatHijri, toHijri } from "./lib/hijri";
import { icon } from "./lib/icons";
import { resolvePlace } from "./lib/location";
import { getPrefs } from "./lib/preferences";
import {
  civilDay,
  dayKey,
  formatTime,
  type Kind,
  methodFor,
  methodTitle,
  type PrayerEvent,
  timeline,
} from "./lib/prayers";

const DAYS = 7;
const KINDS: Kind[] = ["fajr", "sunrise", "dhuhr", "asr", "maghrib", "isha", "lastThird"];

export default function Week() {
  const prefs = useMemo(getPrefs, []);
  const { data: place, isLoading, error } = usePromise(resolvePlace, [prefs.city]);
  const adjustment = parseInt(prefs.hijriAdjustment || "0", 10);
  const days = useMemo(() => {
    if (!place) return [];
    return Array.from({ length: DAYS }, (_, i) => {
      const date = civilDay(new Date(), place.timeZone, i);
      // The timeline names events, so Jumu'ah, Ramadan and the names setting apply here too.
      const events = timeline(place, date, prefs);
      const rows = KINDS.map((kind) => events.find((e) => e.id === `${kind}-${dayKey(date)}`)).filter(
        (e): e is PrayerEvent => e !== undefined,
      );
      return { date, hijri: formatHijri(toHijri(date, adjustment)), rows };
    });
  }, [place]);

  if (error && !place) {
    return (
      <List>
        <List.EmptyView
          icon={Icon.Pin}
          title="No location yet"
          description="Set your city in preferences."
          actions={
            <ActionPanel>
              <Action title="Set Your City" icon={Icon.Gear} onAction={openExtensionPreferences} />
            </ActionPanel>
          }
        />
      </List>
    );
  }

  return (
    <List isLoading={isLoading} isShowingDetail searchBarPlaceholder="Filter days…">
      {days.map(({ date, hijri, rows }, i) => {
        const title =
          i === 0
            ? "Today"
            : date.toLocaleDateString(undefined, {
                weekday: "long",
                day: "numeric",
                month: "short",
              });
        const copy = [
          `${title} · ${hijri}`,
          ...rows.map((r) => `${r.name}: ${formatTime(r.time, place?.timeZone)}`),
        ].join("\n");
        return (
          <List.Item
            key={date.toDateString()}
            title={title}
            subtitle={hijri}
            keywords={[hijri, date.toLocaleDateString(undefined, { weekday: "long" })]}
            detail={
              <List.Item.Detail
                metadata={
                  <List.Item.Detail.Metadata>
                    <List.Item.Detail.Metadata.Label
                      title={date.toLocaleDateString(undefined, {
                        weekday: "long",
                        day: "numeric",
                        month: "long",
                      })}
                      text={hijri}
                    />
                    <List.Item.Detail.Metadata.Separator />
                    {rows.map((row) => (
                      <List.Item.Detail.Metadata.Label
                        key={row.kind}
                        title={row.name}
                        text={formatTime(row.time, place?.timeZone)}
                        icon={icon(row.kind)}
                      />
                    ))}
                    <List.Item.Detail.Metadata.Separator />
                    {place && (
                      <List.Item.Detail.Metadata.Label
                        title="Calculated for"
                        text={`${place.name} · ${methodTitle(methodFor(prefs, place))} · ${prefs.asrMethod === "hanafi" ? "Hanafi" : "Standard"} Asr`}
                      />
                    )}
                  </List.Item.Detail.Metadata>
                }
              />
            }
            actions={
              <ActionPanel>
                <Action.CopyToClipboard title="Copy Day" content={copy} />
                <Action title="Open Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
              </ActionPanel>
            }
          />
        );
      })}
    </List>
  );
}
