import { showHUD } from "@raycast/api";
import { CC_ALL_NOTES_OFF, CC_ALL_SOUND_OFF, encodeControlChange } from "./core/encoding";
import { describe } from "./core/errors";
import { matchDevicePort, portRemaps } from "./core/matching";
import type { ScheduledMessage } from "./core/sending";
import { listDestinations, send } from "./midi-bridge";
import { loadStore, savePortRemaps } from "./storage";

/** The controllers sent to each device, in order, to silence it. */
const PANIC_CONTROLLERS = [CC_ALL_SOUND_OFF, CC_ALL_NOTES_OFF] as const;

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
    // Each reached device contributes PANIC_CONTROLLERS.length messages, in order, so results can be
    // sliced back into per-device chunks when reporting partial failure.
    let reachedDevices = 0;

    for (const device of store.devices) {
      const match = matchDevicePort(destinations, device.port);
      if (match.status !== "matched") {
        continue;
      }
      reachedDevices += 1;
      for (const controller of PANIC_CONTROLLERS) {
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
    const results = await send(messages);
    await savePortRemaps(portRemaps(store.devices, destinations));
    // A device counts as failed if any of its messages failed to send.
    let failedDevices = 0;
    for (let i = 0; i < reachedDevices; i += 1) {
      const chunk = results.slice(i * PANIC_CONTROLLERS.length, (i + 1) * PANIC_CONTROLLERS.length);
      if (chunk.some((result) => !result.isSent)) {
        failedDevices += 1;
      }
    }

    const label = (count: number) => (count === 1 ? "device" : "devices");
    if (failedDevices === 0) {
      return `Panic sent to ${reachedDevices} ${label(reachedDevices)}`;
    }
    const sent = reachedDevices - failedDevices;
    return `Panic sent to ${sent} ${label(sent)}, ${failedDevices} failed`;
  } catch (error) {
    return `Panic failed. ${describe(error)}`;
  }
}
