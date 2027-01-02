import { DateTime } from "luxon";
import { AccessLogEntry } from "../types/AccessLogEntry";

export type AccessLogListItem = {
  id: string;
  title: string;
  subtitle: string;
  date: DateTime;
};

export type DoorAccessLog = {
  deviceId: string;
  deviceName: string;
  items: AccessLogListItem[];
};

const getTitle = (entry: AccessLogEntry) => {
  return DateTime.fromISO(entry.timestamp).toFormat("cccc HH:mm:ss");
};

const getSubTitle = (entry: AccessLogEntry) => {
  const who = entry.data.personName
    ? entry.data.personName
    : entry.messageType.startsWith("remoteAccess")
      ? "Remote access"
      : "Unknown";

  if (entry.messageType.endsWith("Denied")) {
    return `${who} (denied)`;
  }

  // A request alone does not mean that the door was opened.
  return entry.messageType === "remoteAccessRequested" ? `${who} (requested)` : who;
};

export const groupByDoor = (entries: AccessLogEntry[]): DoorAccessLog[] => {
  const groups = new Map<string, DoorAccessLog>();

  for (const entry of entries) {
    const deviceId = entry.scope.deviceId;
    let group = groups.get(deviceId);

    if (!group) {
      group = { deviceId, deviceName: entry.data.deviceName, items: [] };
      groups.set(deviceId, group);
    }

    group.items.push({
      id: entry.id,
      title: getTitle(entry),
      subtitle: getSubTitle(entry),
      date: DateTime.fromISO(entry.timestamp),
    });
  }

  return [...groups.values()];
};
