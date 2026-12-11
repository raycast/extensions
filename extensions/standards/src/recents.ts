import { useLocalStorage } from "@raycast/utils";
import { workspaceId } from "./lib";
import { RecordHit } from "./record-item";

const MAX = 15;

/** The records the user opened from Raycast in this workspace, most recent first. */
export function useRecents() {
  const { value: recents = [], setValue } = useLocalStorage<RecordHit[]>(`recent-records:${workspaceId()}`, []);
  const remember = (record: RecordHit) => {
    const rest = recents.filter((r) => !(r.objectName === record.objectName && r.recordId === record.recordId));
    return setValue([record, ...rest].slice(0, MAX));
  };
  return { recents, remember };
}
