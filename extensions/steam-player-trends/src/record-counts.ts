import { environment, LaunchType, LocalStorage } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { fetchCount, type History, recordCount } from "./steam";

// Runs in the background on the manifest interval: saves the current count of every pinned and recent game.
export default async function RecordCounts() {
  const lists = await Promise.all(
    ["pinned-games", "recent-games"].map(async (key) => JSON.parse((await LocalStorage.getItem<string>(key)) ?? "[]")),
  );
  const ids = new Set<number>(lists.flat().map((g: { id: number }) => g.id));
  // Drop readings of games no longer pinned or recent once they are too old to affect any arrow,
  // so storage stays small but a game searched again within 48h keeps its history.
  const stale = Object.entries(await LocalStorage.allItems<Record<string, string>>()).filter(([key, value]) => {
    if (!key.startsWith("history-") || ids.has(Number(key.slice("history-".length)))) return false;
    const last = (JSON.parse(value) as History).at(-1);
    return !last || last[0] < Date.now() - 48 * 3_600_000;
  });
  await Promise.all(stale.map(([key]) => LocalStorage.removeItem(key)));
  // allSettled: one game failing (offline, no stats) must not stop the others.
  const results = await Promise.allSettled(
    [...ids].map(async (id) => {
      const count = await fetchCount(id);
      if (count !== undefined) await recordCount(id, count);
    }),
  );
  const failed = results.filter((r) => r.status === "rejected");
  // Only when run by hand: an offline computer would otherwise raise this every 10 minutes.
  if (failed.length && environment.launchType === LaunchType.UserInitiated)
    await showFailureToast(failed[0].reason, { title: `Couldn't save ${failed.length} of ${ids.size} games` });
}
