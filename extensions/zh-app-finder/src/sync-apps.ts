import {
  environment,
  LaunchType,
  LaunchProps,
  showHUD,
  LocalStorage,
} from "@raycast/api";
import { writeFileSync, renameSync } from "node:fs";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { updateIndex } from "./runtime";
import { preferences, lastScan } from "./preferences";
import { due } from "./settings";
export default async function command(props: LaunchProps) {
  const manual = environment.launchType === LaunchType.UserInitiated;
  try {
    const opts = await preferences();
    if (manual && props?.launchContext?.activateOnly === true) {
      await showHUD(
        opts.automatic
          ? "已启用后台更新 · 每 " + opts.minutes + " 分钟检查一次"
          : "自动更新已暂停，可在扩展设置中开启",
      );
      return;
    }
    // The Raycast manifest provides a one-minute tick. No scan or AI call
    // takes place until the user's interval has elapsed.
    if (!manual && !due(opts, await LocalStorage.getItem<number>(lastScan)))
      return;
    const started = Date.now();
    const request = props?.launchContext?.request;
    const respond =
      manual && typeof request === "string" && /^[0-9a-f-]{36}$/.test(request)
        ? (payload: object) => {
            const tmp = join(environment.supportPath, randomUUID() + ".tmp");
            writeFileSync(tmp, JSON.stringify({ request, ...payload }), {
              mode: 0o600,
              flag: "wx",
            });
            renameSync(tmp, join(environment.supportPath, "zhup-result.json"));
          }
        : undefined;
    const result = await updateIndex(
      opts,
      manual,
      respond
        ? (_, pending) => {
            if (pending > 0) respond({ state: "working", pending });
          }
        : undefined,
    );
    if (result.state !== "busy") await LocalStorage.setItem(lastScan, started);
    if (manual) {
      const { state, provider, indexed, generated } = result;
      respond?.({ state, provider, indexed, generated });
      await showHUD(result.message);
    }
  } catch {
    if (manual)
      await showHUD("更新未完成，请在扩展设置中检查识别服务或稍后重试");
  }
}
