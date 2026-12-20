import { Image, LocalStorage } from "@raycast/api";
import { dateFormat, hour24 } from "../types/preferences";
import { localStorageKey } from "./costants";
import { CurrentTime, Timezone } from "../types/types";
import { format } from "date-fns";
import Mask = Image.Mask;

export const isEmpty = (string: string | null | undefined) => {
  return !(string != null && String(string).length > 0);
};

export function formatMenubarDate(date: Date) {
  let dateFormatStr: string;
  switch (dateFormat) {
    case "en": {
      dateFormatStr = "MM/dd/yyyy";
      break;
    }
    case "en-GB": {
      dateFormatStr = "dd/MM/yyyy";
      break;
    }
    default: {
      dateFormatStr = "yyyy-MM-dd";
    }
  }
  let sanitizedFormat = dateFormatStr.replace(/y+\/?|\/?y+/gi, "").trim();
  sanitizedFormat = sanitizedFormat
    .replace(/^\/|\/$/g, "")
    .replace(/^\.|\.$/g, "")
    .replace(/^-|-$/g, "");

  const time = date.toLocaleTimeString("en-US", {
    hour12: !hour24,
    hour: "2-digit",
    minute: "2-digit",
  });

  const weekDayShort = new Intl.DateTimeFormat("en-US", { weekday: "short" }).format(date);
  return weekDayShort + " " + format(date, sanitizedFormat) + " " + time;
}

export const buildDayAndNightIcon = (dateTime: string | number, light: boolean) => {
  const date = new Date(dateTime);
  const hour = date.getHours();
  if (hour < 6 || hour >= 18) {
    return light ? "night-icon.svg" : "night-icon@dark.svg";
  } else {
    return light ? "day-icon.svg" : "day-icon@dark.svg";
  }
};

export const buildIntervalTime = (dateTime: string | number) => {
  const date = new Date(dateTime);
  const nowDate = new Date();
  if (date > nowDate) {
    const intervalTime = date.getTime() - nowDate.getTime();
    const hour = Math.floor(intervalTime / 1000 / 60 / 60);
    if (hour + 1 !== 0) {
      return `, ${hour + 1} hour later`;
    }
  } else if (date < nowDate) {
    const intervalTime = nowDate.getTime() - date.getTime();
    const hour = Math.floor(intervalTime / 1000 / 60 / 60);
    if (hour !== 0) {
      return `, ${hour} hour ago`;
    }
  }
  return ``;
};

export const buildFullDateTime = (dateTime: Date) => {
  return (
    dateTime.toLocaleDateString(dateFormat) +
    " " +
    dateTime.toLocaleTimeString("en-US", {
      hour12: !hour24,
      hour: "2-digit",
      minute: "2-digit",
    })
  );
};

const zoneFormatters = new Map<string, Intl.DateTimeFormat>();

// Reads the wall-clock fields of `date` in an IANA time zone.
const getZonedParts = (timezone: string, date: Date) => {
  let formatter = zoneFormatters.get(timezone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat("en-US", {
      timeZone: timezone,
      hourCycle: "h23",
      weekday: "long",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
    zoneFormatters.set(timezone, formatter);
  }
  return Object.fromEntries(formatter.formatToParts(date).map(({ type, value }) => [type, value])) as Record<
    Intl.DateTimeFormatPartTypes,
    string
  >;
};

const getUtcOffsetMinutes = (timezone: string, date: Date) => {
  const { year, month, day, hour, minute, second } = getZonedParts(timezone, date);
  const wallClock = Date.UTC(
    Number(year),
    Number(month) - 1,
    Number(day),
    Number(hour),
    Number(minute),
    Number(second),
  );
  return Math.round((wallClock - date.getTime()) / 60_000);
};

// Has the fields timeapi.io used to return. `dateTime` is the wall-clock time without an offset,
// so the local fields of `new Date(dateTime)` show the time in `timezone`.
export const getCurrentTime = (timezone: string): CurrentTime => {
  const now = new Date();
  const { year, month, day, hour, minute, second, weekday } = getZonedParts(timezone, now);
  const januaryOffset = getUtcOffsetMinutes(timezone, new Date(Date.UTC(Number(year), 0, 1)));
  const julyOffset = getUtcOffsetMinutes(timezone, new Date(Date.UTC(Number(year), 6, 1)));
  return {
    year: Number(year),
    month: Number(month),
    day: Number(day),
    hour: Number(hour),
    minute: Number(minute),
    seconds: Number(second),
    milliSeconds: now.getMilliseconds(),
    dateTime: `${year}-${month}-${day}T${hour}:${minute}:${second}`,
    date: `${month}/${day}/${year}`,
    time: `${hour}:${minute}`,
    timeZone: timezone,
    dayOfWeek: weekday,
    dstActive: getUtcOffsetMinutes(timezone, now) > Math.min(januaryOffset, julyOffset),
  };
};

const clockTimeFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: "UTC",
  hourCycle: hour24 ? "h23" : "h12",
  hour: "2-digit",
  minute: "2-digit",
});

export const formatClockTime = ({ hour, minute }: Pick<CurrentTime, "hour" | "minute">) =>
  clockTimeFormatter.format(Date.UTC(2000, 0, 1, hour, minute));

// `unixtime` is shifted so that its local fields show the time in `timezone`.
export const calculateDateTimeByTimezone = (timezone: string) => {
  const targetDate = new Date(getCurrentTime(timezone).dateTime);

  const date_time = targetDate.toLocaleTimeString("en-US", {
    hour12: !hour24,
    hour: "2-digit",
    minute: "2-digit",
  });

  return {
    utc_offset: String(getUtcOffsetMinutes(timezone, new Date()) / 60),
    date_time: date_time,
    unixtime: targetDate.getTime(),
  };
};

export const calculateTimeInfoByOffset = (unixtime: number, offset: string) => {
  let unixtimeStr = unixtime + "";
  unixtimeStr = unixtimeStr.length === 10 ? unixtimeStr + "000" : unixtimeStr;
  //local current time
  const dateTime = new Date(parseInt(unixtimeStr));
  dateTime.setDate(dateTime.getUTCDate());
  dateTime.setHours(dateTime.getUTCHours() + parseInt(offset));
  dateTime.setMinutes(dateTime.getUTCMinutes());
  //utc time
  const utc = new Date(parseInt(unixtimeStr));
  utc.setDate(utc.getDate());
  utc.setHours(utc.getUTCHours());

  const time = dateTime.toLocaleTimeString("en-US", {
    hour12: !hour24,
    hour: "2-digit",
    minute: "2-digit",
  });

  return {
    time: time,
    dateTime: buildFullDateTime(dateTime),
    utc_datetime: buildFullDateTime(utc),
  };
};

const AVATAR_COLORS = [
  "#DC829A",
  "#D64854",
  "#D47600",
  "#D36CDD",
  "#52A9E4",
  "#7871E8",
  "#70920F",
  "#43B93A",
  "#EB6B3E",
  "#26B795",
  "#D85A9B",
  "#A067DC",
  "#BD9500",
  "#5385D9",
];

// Initials of the first and last word on a colored circle, such as "SF" for San Francisco.
// getAvatarIcon from @raycast/utils draws its initials below the middle of the circle, so this one replaces it.
export const getInitialsIcon = (name: string) => {
  const words = name.trim().split(/\s+/);
  const initials = [words[0], words.length > 1 ? words[words.length - 1] : ""]
    .map((word) => [...word][0] ?? "")
    .join("")
    .toUpperCase();
  const color = AVATAR_COLORS[[...initials].reduce((sum, char) => sum + char.charCodeAt(0), 0) % AVATAR_COLORS.length];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100" viewBox="0 0 100 100">
  <circle cx="50" cy="50" r="50" fill="${color}" />
  <text x="50" y="66" text-anchor="middle" fill="white" font-family="-apple-system, 'SF Pro Text', 'Segoe UI', sans-serif" font-size="44" font-weight="600">${initials}</text>
</svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
};

export const getGridAvatar = (timezone: Timezone) => {
  if (timezone.avatar && timezone.avatar.length > 0) {
    return {
      source: timezone.avatar[0],
      mask: Mask.RoundedRectangle,
    };
  } else {
    return timezone.memoIcon;
  }
};

export const getMenubarAvatar = (timezone: Timezone) => {
  if (timezone.avatar && timezone.avatar.length > 0) {
    return {
      source: timezone.avatar[0],
      mask: Mask.RoundedRectangle,
    };
  } else {
    return {
      source: {
        light: buildDayAndNightIcon(timezone.unixtime, true),
        dark: buildDayAndNightIcon(timezone.unixtime, false),
      },
    };
  }
};

export const addTimeZones = async (starTimezones: Timezone[], timezone: Timezone, index: number = -1) => {
  const _starTimezones = [...starTimezones];
  if (index == -1) {
    _starTimezones.push(timezone);
  } else {
    _starTimezones.splice(index, 0, timezone);
  }
  _starTimezones.forEach((value) => {
    value.date_time = "";
    value.unixtime = 0;
  });
  await LocalStorage.setItem(localStorageKey.STAR_TIMEZONE, JSON.stringify(_starTimezones));
};
