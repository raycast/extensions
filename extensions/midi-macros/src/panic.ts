import { showHUD } from "@raycast/api";
import { CC_ALL_NOTES_OFF, CC_ALL_SOUND_OFF, encodeControlChange } from "./core/encoding";
import { describe } from "./core/errors";
import { matchDevicePort } from "./core/matching";
import type { ScheduledMessage } from "./core/sending";
import { listDestinations, send } from "./midi-bridge";
import { loadStore } from "./storage";

/**
 * Silences every connected device at once with All Sound Off and All Notes Off on its channel, all
 * batched into a single `send` so the whole rig goes quiet together. These are sent instead of
 * transport Stop so gear with a stuck note or a held sustain pedal goes quiet even when it ignores
 * transport. Offline or ambiguous devices are skipped.
 */
export default async function Command() {
  await showHUD(await panic());
}

async function panic(): Promise<string> {
  try {
    const store = await loadStore();
    if (store.devices.length === 0) {
      return "Panic: no devices configured";
    }

    const destinations = await listDestinations();
    const messages: ScheduledMessage[] = [];
    let reachedDevices = 0;

    for (const device of store.devices) {
      const match = matchDevicePort(destinations, device.port);
      if (match.status !== "matched") {
        continue;
      }
      reachedDevices += 1;
      for (const controller of [CC_ALL_SOUND_OFF, CC_ALL_NOTES_OFF]) {
        messages.push({
          uniqueId: match.uniqueId,
          bytes: encodeControlChange({ controller, value: 0, channel: device.channel }),
          offsetMs: 0,
        });
      }
    }

    if (reachedDevices === 0) {
      return "Panic: no devices connected";
    }
    await send(messages);
    return `Panic sent to ${reachedDevices} ${reachedDevices === 1 ? "device" : "devices"}`;
  } catch (error) {
    return `Panic failed. ${describe(error)}`;
  }
}
