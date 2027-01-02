import { randomUUID } from "node:crypto";
import { launchCommand, LaunchType, LocalStorage, showHUD } from "@raycast/api";

// Cleanup can only remove its own session, even if another command starts one
// while removeItem is pending. Older installations stored a single focus-end.
type Session = { key: string; end: number };
async function sessions(): Promise<Session[]> {
  const items = await LocalStorage.allItems();
  return Object.entries(items)
    .flatMap(([key, end]) =>
      (key === "focus-end" || key.startsWith("focus-session:")) &&
      typeof end === "number"
        ? [{ key, end }]
        : [],
    )
    .sort((a, b) => b.end - a.end);
}

export async function currentSession(): Promise<Session | undefined> {
  return (await sessions())[0];
}

export async function endSession({ key, end }: Session, message: string) {
  try {
    if ((await LocalStorage.getItem<number>(key)) !== end) return false;
    await LocalStorage.removeItem(key);
    if ((await LocalStorage.getItem<number>(key)) === end)
      throw new Error("Timer still active");
  } catch {
    await showHUD("Couldn’t end the focus session. Try again.");
    return false;
  }
  await showHUD(message);
  return true;
}
export async function start() {
  let created: string | undefined;
  try {
    const [current, ...older] = await sessions();
    for (const session of older) await LocalStorage.removeItem(session.key);
    if (!current || current.end <= Date.now()) {
      created = "focus-session:" + randomUUID();
      await LocalStorage.setItem(created, Date.now() + 25 * 60000);
      if (current) await LocalStorage.removeItem(current.key);
    }
    await launchCommand({ name: "timer", type: LaunchType.Background });
  } catch {
    if (created !== undefined) {
      try {
        await LocalStorage.removeItem(created);
      } catch {
        await showHUD("Couldn’t verify the focus session. Check Focus Timer.");
        return;
      }
    }
    await showHUD(
      "Couldn’t open Focus Timer. Check that it’s enabled in Raycast.",
    );
    return;
  }
  await showHUD(
    created === undefined
      ? "Focus session already running"
      : "25-minute focus session started",
  );
}
export default start;
