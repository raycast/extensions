import { Grid } from "@raycast/api";
import { Timezone } from "../types/types";
import { formatClockTime, formatMenubarDate, getCurrentTime, getGridAvatar, isEmpty } from "../utils/common-utils";
import { ActionOnTimezone } from "./action-on-timezone";
import { ActionOnStarredTimezone } from "./action-on-starred-timezone";
import { City, timezoneCityName } from "../utils/city-timezones";
import { buildGridCard, describeShortDifference } from "../utils/clock-card";
import { CardStyle, useViewOptions } from "../hooks/useViewOptions";

// The card, title, and subtitle that starred timezones and search results share.
const buildGridContent = (timezone: string, title: string, details: string[], style: CardStyle) => {
  const currentTime = getCurrentTime(timezone);
  const time = formatClockTime(currentTime);
  const subtitle = describeShortDifference(currentTime.dateTime);
  const value = {
    source: {
      light: buildGridCard(time, currentTime.dateTime, style, "light"),
      dark: buildGridCard(time, currentTime.dateTime, style, "dark"),
    },
  };
  const tooltip = [title, ...details, `${formatMenubarDate(new Date(currentTime.dateTime))} · ${subtitle}`].join("\n");
  return { currentTime, title, subtitle, content: { value, tooltip } };
};

export function TimeZoneGridItem(props: {
  index: number;
  timezone: string;
  city?: City;
  starTimezones: Timezone[];
  mutate: () => Promise<void>;
}) {
  const { index, timezone, city, starTimezones, mutate } = props;
  const { cardStyle } = useViewOptions();
  const { currentTime, title, subtitle, content } = buildGridContent(
    timezone,
    city ? city.name : timezoneCityName(timezone),
    city ? [city.region, timezone] : [timezone],
    cardStyle,
  );
  return (
    <Grid.Item
      id={JSON.stringify({ type: city ? "city" : "all", index: index, region: timezone })}
      content={content}
      title={title}
      subtitle={subtitle}
      actions={
        <ActionOnTimezone
          currentTime={currentTime}
          starTimezones={starTimezones}
          timezone={timezone}
          alias={city?.name}
          mutate={mutate}
          showDetail={false}
          showDetailMutate={undefined}
        />
      }
    />
  );
}

export function StarredTimeZoneGridItem(props: {
  index: number;
  timezone: Timezone;
  starTimezones: Timezone[];
  mutate: () => Promise<void>;
}) {
  const { index, timezone, starTimezones, mutate } = props;
  const { cardStyle } = useViewOptions();
  const { currentTime, title, subtitle, content } = buildGridContent(
    timezone.timezone,
    isEmpty(timezone.alias) ? timezoneCityName(timezone.timezone) : String(timezone.alias),
    [timezone.timezone],
    cardStyle,
  );
  return (
    <Grid.Item
      id={JSON.stringify({ type: "star", index: index, region: timezone.timezone })}
      content={content}
      title={title}
      subtitle={subtitle}
      accessory={{
        icon: getGridAvatar(timezone),
        tooltip: `${isEmpty(timezone.alias) ? "" : `${timezone.alias}\n`}${timezone.memo ?? ""}`,
      }}
      actions={
        <ActionOnStarredTimezone
          index={index}
          currentTime={currentTime}
          starTimezones={starTimezones}
          timezone={timezone}
          mutate={mutate}
          showDetail={false}
          showDetailMutate={undefined}
        />
      }
    />
  );
}
