import { LocalStorage } from "@raycast/api";
import { withWorkerLock } from "./WorkerLock";

export type ActivityRef = { kind: "project" | "task"; id: string };
export const refKey = ({ kind, id }: ActivityRef) => kind + ":" + id;
const key = (userId: string) => "recent-activity:" + userId;

export async function readHistory(userId: string): Promise<ActivityRef[]> {
  const value = await LocalStorage.getItem<string>(key(userId));
  if (!value) return [];
  let refs: unknown;
  try {
    refs = JSON.parse(value);
  } catch {
    // A damaged history starts over with the next recorded item.
  }
  if (!Array.isArray(refs)) return [];
  return refs
    .filter(
      (ref): ref is ActivityRef =>
        (ref?.kind === "project" || ref?.kind === "task") &&
        typeof ref.id === "string" &&
        /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(ref.id),
    )
    .slice(0, 60);
}

export async function recordActivity(ref: ActivityRef) {
  // History is best-effort. A storage failure must never turn a saved task or booking into a failed one.
  try {
    const userId = await LocalStorage.getItem<string>("userId");
    if (!userId) return;
    await withWorkerLock("activity", async (assertOwner) => {
      const history = await readHistory(userId);
      const next = [{ kind: ref.kind, id: ref.id }, ...history.filter((item) => refKey(item) !== refKey(ref))];
      await assertOwner();
      await LocalStorage.setItem(key(userId), JSON.stringify(next.slice(0, 60)));
    });
  } catch {
    console.warn("Couldn't save recent awork activity");
  }
}
