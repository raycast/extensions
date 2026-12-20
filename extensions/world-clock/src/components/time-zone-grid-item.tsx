import { Grid } from "@raycast/api";
import { Timezone } from "../types/types";
import {
  buildFullDateTime,
  buildIntervalTime,
  formatMenubarDate,
  getCurrentTime,
  getGridAvatar,
  isEmpty,
} from "../utils/common-utils";
import { ActionOnTimezone } from "./action-on-timezone";
import { ActionOnStarredTimezone } from "./action-on-starred-timezone";
import { City, getTimezoneKeywords } from "../utils/city-timezones";
import { buildClockCard } from "../utils/clock-card";
import { cardStyle } from "../types/preferences";

export function TimeZoneGridItem(props: {
  index: number;
  timezone: string;
  city?: City;
  starTimezones: Timezone[];
  mutate: () => Promise<void>;
}) {
  const { index, timezone, city, starTimezones, mutate } = props;
  const currentTime = getCurrentTime(timezone);
  const dateTime = new Date(currentTime.dateTime);
  return (
    <Grid.Item
      id={JSON.stringify({ type: city ? "city" : "all", index: index, region: timezone })}
      content={{
        value: {
          source: {
            light: `clock-icons/${dateTime.getHours()}.svg`,
            dark: `clock-icons@dark/${dateTime.getHours()}.svg`,
          },
        },
        tooltip: `${city ? `${city.name}, ${city.region}\n${timezone}\n` : ""}${formatMenubarDate(dateTime)}${buildIntervalTime(currentTime.dateTime)}`,
      }}
      subtitle={formatMenubarDate(dateTime)}
      title={city ? city.name : timezone}
      keywords={city ? city.keywords : getTimezoneKeywords(timezone)}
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
  const keywords = getTimezoneKeywords(timezone.timezone);
  return (
    <Grid.Item
      id={JSON.stringify({ type: "star", index: index, region: timezone.timezone })}
      content={{
        value:
          cardStyle === "Digital" || cardStyle === "Analog"
            ? buildClockCard(starTimezones[index], cardStyle)
            : {
                source: {
                  light: `clock-icons/${new Date(starTimezones[index].unixtime).getHours()}.svg`,
                  dark: `clock-icons@dark/${new Date(starTimezones[index].unixtime).getHours()}.svg`,
                },
              },
        tooltip: `${starTimezones[index].timezone}${isEmpty(starTimezones[index].alias) ? "" : `\n${starTimezones[index].alias}`}
${buildFullDateTime(new Date(starTimezones[index].unixtime))}${buildIntervalTime(starTimezones[index].unixtime)}`,
      }}
      keywords={keywords}
      title={isEmpty(starTimezones[index].alias) ? timezone.timezone : starTimezones[index].alias + ""}
      subtitle={starTimezones[index].date_time + buildIntervalTime(starTimezones[index].unixtime)}
      accessory={{
        icon: getGridAvatar(starTimezones[index]),
        tooltip: `${isEmpty(starTimezones[index].alias) ? "" : `${starTimezones[index].alias}\n`}
${starTimezones[index].memo}`,
      }}
      actions={
        <ActionOnStarredTimezone
          index={index}
          currentTime={getCurrentTime(timezone.timezone)}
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
