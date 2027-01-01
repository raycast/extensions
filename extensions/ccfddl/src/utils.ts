import { Color } from "@raycast/api";
import { Deadline } from "./deadlines";
import { Item } from "./types";

const localDeadline = new Intl.DateTimeFormat(undefined, {
  year: "numeric",
  month: "short",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});

const shortDate = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" });
const day = 24 * 60 * 60 * 1000;

export function deadlineStyle(next: Deadline) {
  const remaining = next.time - Date.now();
  const color = remaining <= day ? Color.Red : remaining <= 7 * day ? Color.Orange : Color.Blue;
  const time = localDeadline.format(next.time);
  const date = { value: shortDate.format(next.time), color };
  const accessory = { ...(remaining <= 7 * day ? { tag: date } : { text: date }), tooltip: `${next.stage} · ${time}` };
  return { color, time, accessory };
}

export function conferenceDetails(item: Item, next?: Deadline) {
  const matching = next && item.confs.find((conf) => conf.year === next.year && conf.link === next.link);
  const edition = matching ?? item.confs[0];
  const link = edition.link;
  const website = typeof link === "string" && /^https?:\/\//i.test(link) && URL.canParse(link) ? link : undefined;
  const title = `${item.title} ${edition.year}`;
  return { edition, website, title };
}
