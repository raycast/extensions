import { Deadline } from "./deadlines";
import { Item } from "./types";

export const localDeadline = new Intl.DateTimeFormat(undefined, {
  year: "numeric",
  month: "short",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});

export function conferenceDetails(item: Item, next?: Deadline) {
  const edition = next ? item.confs.find((conf) => conf.year === next.year && conf.link === next.link) : item.confs[0];
  const link = edition?.link;
  const website = typeof link === "string" && /^https?:\/\//i.test(link) && URL.canParse(link) ? link : undefined;
  const heading = `**${item.title} ${edition?.year ?? ""}**`;
  const markdown = [
    website ? `${heading} · [Website](<${website}>)` : heading,
    next ? `**${next.stage} Deadline (Local)** · ${localDeadline.format(next.time)}` : "No upcoming deadline",
    [edition?.date, edition?.place].filter((value) => value && !/^(TBD|TBA)$/i.test(value)).join(" · "),
  ]
    .filter(Boolean)
    .join("  \n");
  return { edition, website, markdown };
}
