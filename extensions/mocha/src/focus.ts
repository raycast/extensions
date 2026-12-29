import { launchCommand, LaunchType, LocalStorage, showHUD } from "@raycast/api";
export const key = "focus-end";
export async function start() {
  let created: number | undefined;
  try {
    const current = await LocalStorage.getItem<number>(key);
    const active = current && current > Date.now();
    if (!active) {
      created = Date.now() + 25 * 60000;
      await LocalStorage.setItem(key, created);
    }
    await launchCommand({ name: "timer", type: LaunchType.Background });
  } catch {
    if (created !== undefined) {
      try {
        if ((await LocalStorage.getItem<number>(key)) === created)
          await LocalStorage.removeItem(key);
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
