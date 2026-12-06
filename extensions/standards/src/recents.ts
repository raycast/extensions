import { LocalStorage } from "@raycast/api";
import { useEffect, useState } from "react";
import { RecordHit } from "./record-item";

const KEY = "recent-records";
const MAX = 15;

async function load(): Promise<RecordHit[]> {
  const raw = await LocalStorage.getItem<string>(KEY);
  return raw ? (JSON.parse(raw) as RecordHit[]) : [];
}

/** Remembers a record the user opened from Raycast, most recent first. */
export async function rememberRecord(record: RecordHit) {
  const rest = (await load()).filter((r) => !(r.objectName === record.objectName && r.recordId === record.recordId));
  await LocalStorage.setItem(KEY, JSON.stringify([record, ...rest].slice(0, MAX)));
}

export function useRecents() {
  const [recents, setRecents] = useState<RecordHit[]>([]);
  useEffect(() => {
    load().then(setRecents);
  }, []);
  return recents;
}
