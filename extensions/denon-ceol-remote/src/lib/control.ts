import { queryStatus, sendCommand, sendCommands } from "./denon";
import {
  DENON_COMMANDS,
  DenonCommand,
  formatSetVolumeCommand,
  parseVolumeStatus,
  parseMuteStatus,
} from "./format";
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
  if (command.startsWith("MV")) return writeVolume(preferences, command);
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
  // An absolute target keeps concurrent increases within the configured limit.
  const level = await readVolume(preferences);
  if (level === null) throw new Error("Could not read the current volume");
  const target = volumeTarget(level, steps, preferences.maxSetVolume);
  await pauseBetweenVolumeRequests();
  if (target === level) return;
  await writeVolume(
    preferences,
    formatSetVolumeCommand(target, Math.max(level, preferences.maxSetVolume)),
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
