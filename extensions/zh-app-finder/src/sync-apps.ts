import { environment, LaunchType, showHUD, LocalStorage } from "@raycast/api";
import { updateIndex } from "./runtime";
import { preferences, lastScan } from "./preferences";
import { due } from "./settings";

export default async function command() {
  const manual = environment.launchType === LaunchType.UserInitiated;
  try {
    const options = await preferences();
    if (!manual && !due(options, await LocalStorage.getItem<number>(lastScan)))
      return;
    const started = Date.now();
    const result = await updateIndex(options, manual);
    if (result.state !== "busy") await LocalStorage.setItem(lastScan, started);
    if (manual) await showHUD(result.message);
  } catch {
    if (manual) await showHUD("更新未完成，请检查扩展设置或稍后重试");
  }
}
