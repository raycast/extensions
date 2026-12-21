import { Image, List } from "@raycast/api";
import { Timezone } from "../types/types";
import { TimeInfoDetail } from "./time-info-detail";
import {
  buildDayAndNightIcon,
  buildFullDateTime,
  buildIntervalTime,
  formatClockTime,
  formatMenubarDate,
  getCurrentTime,
  getInitialsIcon,
  isEmpty,
} from "../utils/common-utils";
import { ActionOnTimezone } from "./action-on-timezone";
import { MutatePromise } from "@raycast/utils";
import { ActionOnStarredTimezone } from "./action-on-starred-timezone";
import { City, getTimezoneKeywords } from "../utils/city-timezones";
import Mask = Image.Mask;

export function TimeZoneListItem(props: {
  index: number;
  timezone: string;
  city?: City;
  starTimezones: Timezone[];
  mutate: () => Promise<void>;
  showDetailMutate: MutatePromise<boolean | undefined, boolean | undefined>;
  showDetail: boolean;
}) {
  const { index, timezone, city, starTimezones, mutate, showDetailMutate, showDetail } = props;
  const currentTime = getCurrentTime(timezone);
  return (
    <List.Item
      id={JSON.stringify({ type: city ? "city" : "all", index: index, region: timezone })}
      icon={getInitialsIcon(city ? city.name : timezone.replace("/", " "))}
      title={city ? city.name : timezone}
      // The detail panel shows the full region, so the narrow list only needs the state or province.
      subtitle={showDetail ? city?.region.split(", ")[0] : city?.region}
      keywords={city ? city.keywords : getTimezoneKeywords(timezone)}
      accessories={[
        {
          text: formatClockTime(currentTime),
          tooltip: formatMenubarDate(new Date(currentTime.dateTime)) + buildIntervalTime(currentTime.dateTime),
        },
      ]}
      detail={<TimeInfoDetail currentTime={currentTime} city={city} />}
      actions={
        <ActionOnTimezone
          currentTime={currentTime}
          starTimezones={starTimezones}
          timezone={timezone}
          alias={city?.name}
          mutate={mutate}
          showDetail={showDetail}
          showDetailMutate={showDetailMutate}
        />
      }
    />
  );
}

export function StarredTimeZoneListItem(props: {
  index: number;
  timezone: Timezone;
  starTimezones: Timezone[];
  mutate: () => Promise<void>;
  showDetailMutate: MutatePromise<boolean | undefined, boolean | undefined>;
  showDetail: boolean;
}) {
  const { index, timezone, starTimezones, mutate, showDetailMutate, showDetail } = props;
  const keywords = getTimezoneKeywords(timezone.timezone);
  const starTimezone = starTimezones[index];
  const currentTime = getCurrentTime(timezone.timezone);

  return (
    <List.Item
      id={JSON.stringify({ type: "star", index: index, region: timezone.timezone })}
      icon={{
        source: {
          light: buildDayAndNightIcon(starTimezone.unixtime, true),
          dark: buildDayAndNightIcon(starTimezone.unixtime, false),
        },
      }}
      keywords={keywords}
      title={
        isEmpty(starTimezone.alias)
          ? timezone.timezone
          : {
              value: String(starTimezone.alias),
              tooltip: String(timezone.timezone),
            }
      }
      accessories={(starTimezone.avatar
        ? (starTimezone.avatar.map((value) => {
            return { icon: { source: value, mask: Mask.RoundedRectangle } };
          }) as [])
        : [{}]
      ).concat([
        !isEmpty(starTimezone.memo) && showDetail
          ? {
              icon: starTimezone.memoIcon,
              tooltip: starTimezone.memo,
            }
          : {},
        showDetail
          ? {
              text: starTimezone.date_time,
              tooltip: buildFullDateTime(new Date(starTimezone.unixtime)) + buildIntervalTime(starTimezone.unixtime),
            }
          : {
              text: starTimezone.date_time + buildIntervalTime(starTimezone.unixtime),
              tooltip: buildFullDateTime(new Date(starTimezone.unixtime)) + buildIntervalTime(starTimezone.unixtime),
            },
      ])}
      subtitle={
        !isEmpty(starTimezone.memo) && !showDetail
          ? {
              value: starTimezone.memo + "",
              tooltip: "Memo: " + starTimezone.memo,
            }
          : undefined
      }
      detail={<TimeInfoDetail timezone={starTimezones[index]} currentTime={currentTime} />}
      actions={
        <ActionOnStarredTimezone
          index={index}
          currentTime={currentTime}
          starTimezones={starTimezones}
          timezone={timezone}
          mutate={mutate}
          showDetail={showDetail}
          showDetailMutate={showDetailMutate}
        />
      }
    />
  );
}
