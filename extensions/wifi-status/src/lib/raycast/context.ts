import { getPreferenceValues } from "@raycast/api";
import { collect, type CollectContext, type CollectPlan } from "../collect";
import { chooseTarget } from "../settings";
import { exec } from "../exec";
import type { Readings } from "../types";
import { readNames, SWIFT_BINARY } from "./helper-app";
import { lastSpeedResult, loadAuthorization, loadSalt, loadTargetOverride, saveAuthorization } from "./storage";

/** The ping target: the one set in the Internet pane (LocalStorage), else the preference, else 1.1.1.1. */
export async function internetTarget(): Promise<string> {
  const { internetTarget } = getPreferenceValues<Preferences>();
  // An IP address or host name only; never something ping could read as an option ("-f").
  return chooseTarget(await loadTargetOverride().catch(() => null), internetTarget);
}

/**
 * Reads names through the helper app once the user allowed Location, never prompting. A stored "denied" is
 * checked again too (the user may have turned Location on in System Settings); that check can't prompt
 * either, because the helper only asks when told to.
 */
async function namesIfAllowed() {
  const auth = await loadAuthorization();
  if (auth !== "authorized" && auth !== "denied" && auth !== "restricted")
    // Never asked: say so, so the Location banner can offer Show Network Name.
    return { authorization: auth ?? "notDetermined", ssid: null, bssid: null };
  const names = await readNames(false, false);
  if (names) await saveAuthorization(names.authorization);
  return names;
}

async function makeContext(): Promise<CollectContext> {
  return {
    exec,
    swiftBinary: SWIFT_BINARY,
    internetTarget: await internetTarget(),
    names: namesIfAllowed,
    lastSpeedTest: (key) => lastSpeedResult(key),
  };
}

export async function collectOnce(previous: Readings | null, plan: CollectPlan): Promise<Readings> {
  await loadSalt(); // sets the network-key salt before any key is computed
  return collect(await makeContext(), previous, plan);
}
