import { AI, environment, getApplications, confirmAlert } from "@raycast/api";
import { makeEngine } from "./model";
import { scan } from "./scan";
import { synchronize } from "./storage";
import { Options, defaults, names, candidates } from "./settings";
import { discoverLocal } from "./mac-apps";

export function configuration(settings: Options = defaults) {
  const label = names[settings.recognition];
  try {
    const engine = makeEngine(
      settings,
      settings.recognition === "raycast" && environment.canAccess(AI)
        ? {
            name: "Raycast AI",
            ask: (p, signal) => AI.ask(p, { creativity: "low", signal }),
          }
        : undefined,
    );
    return {
      engine,
      label,
      warning:
        settings.recognition === "raycast" && !engine
          ? "Raycast AI 不可用，请检查账户权限或打开扩展设置"
          : undefined,
    };
  } catch {
    return {
      engine: undefined,
      label,
      warning: "请打开扩展设置 填写或检查模型参数",
    };
  }
}
type RefreshOptions = Omit<
  Parameters<typeof synchronize>[0],
  "dir" | "discover"
>;
export function refresh(
  options: RefreshOptions = {},
  mode: "paths" | "full" | "incremental" = "paths",
) {
  const dir = environment.supportPath;
  return synchronize({
    ...options,
    dir,
    discover: async (previous) => {
      const registered = await getApplications().catch(() => []);
      if (mode === "paths") return scan([...previous, ...registered]);
      return discoverLocal(previous, registered, mode === "incremental");
    },
  });
}
export function confirmRecognition(
  destination: string,
  approved: ReadonlyMap<string, string>,
  refreshed = false,
) {
  // The alert has no scroll area. Bound both the example count and the text,
  // never the set that the user can approve.
  const sample: string[] = [];
  for (const name of approved.values()) {
    if (sample.length === 3 || [...sample, name].join("、").length > 42) break;
    sample.push(name);
  }
  const hidden = approved.size - sample.length;
  const summary =
    sample.join("、") +
    (hidden && sample.length ? ` 等 ${approved.size} 款` : "");
  return confirmAlert({
    title: `允许识别全部 ${approved.size} 款应用？`,
    message: [
      "仅发送应用名至 " + destination,
      summary,
      hidden ? "完整清单可在 zhapp 搜「待识别」查看。" : "",
    ]
      .filter(Boolean)
      .join("\n"),
    primaryAction: { title: "确认识别" },
    dismissAction: { title: refreshed ? "仅更新本机" : "取消" },
  });
}

export async function updateIndex(
  settings: Options,
  manual: boolean,
  update?: RefreshOptions["update"],
) {
  const dir = environment.supportPath;
  const config = configuration(settings);
  const local = await refresh({ update }, manual ? "full" : "incremental");
  const result = (state: string, message: string, generated = 0) => ({
    state,
    message,
    generated,
    indexed: local.rows.length,
    provider: settings.recognition,
  });
  if (local.busy) return result("busy", "索引正在更新，请稍后重试");
  const count = local.rows.length;
  if (settings.recognition === "offline" || (!manual && !settings.autoSince))
    return result("local", `本地已索引 ${count} 款应用`);
  if (!config.engine)
    return result(
      "unavailable",
      config.warning || "所选服务不可用，请打开扩展设置",
    );
  const approved = candidates(
    dir,
    local.rows,
    manual ? undefined : settings.autoSince,
  );
  if (!approved.size)
    return result("cached", `${config.label} · 已索引 ${count} 款，无需识别`);
  if (manual) {
    const ok = await confirmRecognition(
      config.engine.destination || config.label,
      approved,
      true,
    );
    if (!ok) return result("cancelled", `已取消识别 · 本地已索引 ${count} 款`);
  }
  const res = await refresh({
    engine: config.engine,
    approved,
    update,
    retry: manual,
  });
  if (res.busy) return result("busy", "未发送识别请求，索引更新完成后请重试");
  return result(
    res.lastError ? "partial" : "recognized",
    `${config.label} · 识别 ${res.generated} 款${res.lastError ? " · " + res.lastError : ""}`,
    res.generated,
  );
}
