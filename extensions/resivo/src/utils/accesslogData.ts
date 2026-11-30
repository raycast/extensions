import { DateTime } from "luxon";
import { AccessLogEntry } from "../types/AccessLogEntry";

export type AccessLogListItem = {
  id: string;
  title: string;
  subtitle: string;
  date: DateTime;
};

export type ComponentGroupedAccessLog = { [key: string]: AccessLogListItem[] };

const getTitle = (entry: AccessLogEntry) => {
  return DateTime.fromISO(entry.timestamp).toFormat("cccc HH:mm:ss");
};

const getSubTitle = (entry: AccessLogEntry) => {
  const who = entry.data.personName
    ? entry.data.personName
    : entry.messageType.startsWith("remoteAccess")
      ? "Remote access"
      : "Unknown";

  return entry.messageType.endsWith("Denied") ? `${who} (denied)` : who;
};

export const groupByComponent = (entries: AccessLogEntry[]): ComponentGroupedAccessLog => {
  return entries.reduce<ComponentGroupedAccessLog>((acc, entry) => {
    const componentTitle = entry.data.deviceName;
    const listItem: AccessLogListItem = {
      id: entry.id,
      title: getTitle(entry),
      subtitle: getSubTitle(entry),
      date: DateTime.fromISO(entry.timestamp),
    };

    if (!acc[componentTitle]) {
      acc[componentTitle] = [];
    }
    acc[componentTitle].push(listItem);

    return acc;
  }, {});
};
