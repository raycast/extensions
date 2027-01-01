import { type LaunchProps, showHUD } from "@raycast/api";
import { macroIdFromContext, NO_MACRO_ID_MESSAGE } from "./core/deeplink";
import { describe } from "./core/errors";
import { portRemaps } from "./core/matching";
import type { Device } from "./core/model";
import { devicesSentTo, encodePreset, summarizeSend } from "./core/preset";
import { listDestinations, send } from "./midi-bridge";
import { loadStore, savePortRemaps } from "./storage";

/**
 * Fire Macro exists as the no-view target for Quicklinks (and the hotkeys assigned to them), which
 * carry the macro id in `launchContext.presetId`. Firing by hand happens in Search Macros, so a
 * direct launch has nothing to fire and says how to create a Quicklink instead.
 */
export default async function Command({ launchContext }: LaunchProps<{ launchContext: { presetId?: unknown } }>) {
  await showHUD(await fire(macroIdFromContext(launchContext)));
}

async function fire(presetId: string | undefined): Promise<string> {
  if (!presetId) {
    return `nothing sent. ${NO_MACRO_ID_MESSAGE}`;
  }

  let encoded: ReturnType<typeof encodePreset>;
  let presetName: string;
  let devices: Device[];
  let destinations: Awaited<ReturnType<typeof listDestinations>>;
  try {
    const store = await loadStore();
    const preset = store.presets.find(({ id }) => id === presetId);
    if (preset === undefined) {
      return `nothing sent. No macro with id "${presetId}"`;
    }
    presetName = preset.name;
    devices = store.devices;
    destinations = await listDestinations();
    encoded = encodePreset(preset, devices, destinations);
  } catch (error) {
    // A bad store, an invalid step, or a failed destination list all land here with nothing sent.
    return `nothing sent. ${describe(error)}`;
  }

  try {
    const results = await send(encoded.messages);
    await savePortRemaps(portRemaps(devicesSentTo(devices, encoded), destinations));
    return summarizeSend(presetName, encoded, results);
  } catch (error) {
    // Swift stopped without reporting results, so the messages may or may not be out.
    return `sending failed. ${describe(error)}`;
  }
}
