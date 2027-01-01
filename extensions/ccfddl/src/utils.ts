import { nextDeadline } from "./deadlines";
import { Item } from "./types";

export function conferenceDetails(item: Item) {
  const next = nextDeadline(item.confs, Date.now());
  const edition = next ? item.confs.find((conf) => conf.year === next.year && conf.link === next.link) : item.confs[0];
  const link = edition?.link;
  const website = typeof link === "string" && /^https?:\/\//i.test(link) && URL.canParse(link) ? link : undefined;
  const deadline = next ? new Date(next.time).toLocaleString() : "No upcoming deadline";
  const stage = next ? `${next.stage} Deadline (Local)` : "Deadline";
  const markdown = `
**${item.title} ${edition?.year ?? ""}**

| Information | Value |
| ----------- | ----- |
| ${stage} | ${deadline} |
| Date | ${edition?.date || "Not announced"} |
| Location | ${edition?.place || "Not announced"} |
| Website | ${website ? `[Conference website](${website})` : "Not announced"} |
  `.trim();
  return { edition, website, markdown };
}
