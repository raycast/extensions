import { Settings } from "./model";
import { canShare, publicName } from "./privacy";
import type { Cached } from "./storage";

export type Provider = NonNullable<Settings["recognition"]>;
export type Options = Settings & {
  recognition: Provider;
  automatic: boolean;
  minutes: number;
  autoSince?: number;
};
export const defaults: Options = {
  recognition: "raycast",
  automatic: true,
  minutes: 10,
};
export const names: Record<Provider, string> = {
  raycast: "Raycast AI",
  offline: "本地词库",
  ollama: "本机 Ollama",
  custom: "自定义 AI",
};
export function due(
  options: Options,
  last: number | undefined,
  now = Date.now(),
) {
  return (
    options.automatic &&
    (!last || last > now || now - last >= options.minutes * 60000)
  );
}
export function candidates(
  dir: string,
  rows: Cached[],
  since?: number,
  now = Date.now(),
) {
  const selected = rows
    .filter(
      (r) =>
        !r.source &&
        r.info.cat === "other" &&
        (since === undefined ||
          (!!since &&
            !!r.discoveredAt &&
            r.discoveredAt > since &&
            r.discoveredAt <= now &&
            (!r.retry || r.retry <= now))) &&
        canShare(dir, r),
    )
    .sort(
      (a, b) =>
        Number(!!a.retry) - Number(!!b.retry) ||
        (b.discoveredAt || 0) - (a.discoveredAt || 0),
    );
  return new Map(selected.map((r) => [r.path, publicName(r)!]));
}

export type NativeSettings = {
  recognition?: Provider;
  endpoint?: string;
  apiKey?: string;
  model?: string;
  automaticUpdates?: boolean;
  updateMinutes?: string;
  recognizeNew?: boolean;
};
