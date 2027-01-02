import { getPreferenceValues, LocalStorage, open } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { LaunchTarget, OpenMode } from "./discord";
import { recordRecent } from "./recents";

export const openModeStorageKey = "setting:openIn";

function isOpenMode(value: unknown): value is OpenMode {
  return value === "app" || value === "web";
}

export function getPreferredOpenMode(): OpenMode {
  return getPreferenceValues<Preferences>().openIn === "web" ? "web" : "app";
}

export function parseOpenModeOverride(value: unknown, prefMode: OpenMode): OpenMode | undefined {
  if (typeof value !== "string") return undefined;

  try {
    const parsed = JSON.parse(value) as {
      mode?: unknown;
      basedOnPref?: unknown;
    };
    if (!isOpenMode(parsed.mode) || !isOpenMode(parsed.basedOnPref)) {
      return undefined;
    }
    if (parsed.basedOnPref !== prefMode) return undefined;
    return parsed.mode;
  } catch {
    return undefined;
  }
}

export async function readEffectiveOpenMode(): Promise<OpenMode> {
  const prefMode = getPreferredOpenMode();
  try {
    const raw = await LocalStorage.getItem(openModeStorageKey);
    if (raw === undefined || raw === null) return prefMode;

    const override = parseOpenModeOverride(raw, prefMode);
    if (override === undefined || override === prefMode) {
      await LocalStorage.removeItem(openModeStorageKey).catch(() => undefined);
      return prefMode;
    }
    return override;
  } catch {
    return prefMode;
  }
}

export async function toggleOpenMode(): Promise<OpenMode> {
  const prefMode = getPreferredOpenMode();
  const current = await readEffectiveOpenMode();
  const next: OpenMode = current === "app" ? "web" : "app";

  if (next === prefMode) {
    await LocalStorage.removeItem(openModeStorageKey);
  } else {
    await LocalStorage.setItem(openModeStorageKey, JSON.stringify({ mode: next, basedOnPref: prefMode }));
  }
  return next;
}

export async function openDiscordDestination(
  appUrl: string,
  webUrl: string,
  modeOverride?: OpenMode,
): Promise<boolean> {
  const mode = modeOverride ?? (await readEffectiveOpenMode());
  try {
    if (mode === "web") {
      await open(webUrl, getPreferenceValues<Preferences>().browser);
    } else {
      await open(appUrl);
    }
    return true;
  } catch (error) {
    await showFailureToast(error, { title: "Could Not Open Discord" });
    return false;
  }
}

export async function openLaunchTarget(target: LaunchTarget, modeOverride?: OpenMode): Promise<boolean> {
  if (!(await openDiscordDestination(target.appUrl, target.webUrl, modeOverride))) {
    return false;
  }

  try {
    await recordRecent(target.kind, target.target);
  } catch (error) {
    await showFailureToast(error, { title: "Could Not Update Recents" });
  }
  return true;
}
