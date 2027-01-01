import {
  decreaseVolume,
  queryStatus,
  sendCommand,
  sendCommands,
} from "./denon";
import {
  DENON_COMMANDS,
  DenonCommand,
  formatSetVolumeCommand,
  parseVolumeStatus,
  parseMuteStatus,
} from "./format";
import {
  batchGlobalVolume,
  volumeDirectory,
  withVolumeLock,
} from "./global-volume";
import { ControlPreferences } from "./preferences";

// Some receivers refuse a new connection just after the previous one closes.
function pauseBetweenVolumeRequests() {
  return new Promise<void>((resolve) => setTimeout(resolve, 150));
}

async function writeVolume(
  preferences: ControlPreferences,
  command: DenonCommand,
) {
  await sendCommand(preferences, command);
  await pauseBetweenVolumeRequests();
}

export async function sendControl(
  preferences: ControlPreferences,
  command: DenonCommand,
) {
  if (command === DENON_COMMANDS.volumeUp) {
    return sendVolumeSteps(preferences, 1);
  }
  if (command.startsWith("MV")) {
    return withVolumeLock(volumeDirectory(preferences), () =>
      writeVolume(preferences, command),
    );
  }
  return sendCommand(preferences, command);
}

export async function readVolume(preferences: ControlPreferences) {
  const [reply] = await sendCommands(preferences, [DENON_COMMANDS.queryVolume]);
  return parseVolumeStatus(reply);
}

export function volumeTarget(
  level: number,
  steps: number,
  limit: number,
): number {
  if (steps > 0 && level >= limit) {
    throw new Error(`Volume limit reached (${limit})`);
  }
  return steps > 0
    ? Math.min(level + steps, limit)
    : Math.max(0, level + steps);
}

export async function sendVolumeSteps(
  preferences: ControlPreferences,
  steps: number,
) {
  if (!steps) return;
  return withVolumeLock(volumeDirectory(preferences), () =>
    applyVolumeSteps(preferences, steps),
  );
}

export async function sendShortcutSteps(
  preferences: ControlPreferences,
  step: number,
) {
  return batchGlobalVolume(volumeDirectory(preferences), step, (steps) =>
    applyVolumeSteps(preferences, steps),
  );
}

// Both callers hold the same receiver lock across the read and write.
async function applyVolumeSteps(
  preferences: ControlPreferences,
  steps: number,
) {
  if (steps === -1) return writeVolume(preferences, DENON_COMMANDS.volumeDown);
  if (steps < 0) {
    await decreaseVolume(preferences, -steps);
    return pauseBetweenVolumeRequests();
  }
  // An absolute target keeps concurrent increases within the configured limit.
  const level = await readVolume(preferences);
  if (level === null) throw new Error("Could not read the current volume");
  const target = volumeTarget(level, steps, preferences.maxSetVolume);
  await pauseBetweenVolumeRequests();
  await writeVolume(
    preferences,
    formatSetVolumeCommand(target, preferences.maxSetVolume),
  );
}

export async function nextMuteCommand(preferences: ControlPreferences) {
  const [reply] = await sendCommands(preferences, [DENON_COMMANDS.queryMute]);
  const muted = parseMuteStatus(reply);
  if (muted === null) throw new Error("Could not read mute status");
  return muted ? DENON_COMMANDS.muteOff : DENON_COMMANDS.muteOn;
}

export async function readControlStatus(
  preferences: ControlPreferences,
  command?: DenonCommand,
) {
  const expected =
    command === DENON_COMMANDS.muteOn || command === DENON_COMMANDS.muteOff
      ? command === DENON_COMMANDS.muteOn
      : null;
  let status = await queryStatus(preferences);
  if (expected !== null && status.muted !== expected) {
    // The receiver may still report its previous state immediately after a write.
    await new Promise((resolve) => setTimeout(resolve, 150));
    status = await queryStatus(preferences);
  }
  return {
    status,
    muteConfirmed: expected === null || status.muted === expected,
  };
}
