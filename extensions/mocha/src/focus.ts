import { launchCommand, LaunchType, LocalStorage, showHUD } from "@raycast/api";
export const key = "focus-end";
export async function start() {
  const current = await LocalStorage.getItem<number>(key);
  const active = current && current > Date.now();
  if (!active) await LocalStorage.setItem(key, Date.now() + 25 * 60000);
  await launchCommand({ name: "timer", type: LaunchType.Background });
  await showHUD(
    active
      ? "Focus session already running"
      : "25-minute focus session started",
  );
}
export default start;
