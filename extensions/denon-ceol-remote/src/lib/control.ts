import { queryStatus, sendCommand, sendCommands } from "./denon";
import {
  DENON_COMMANDS,
  DenonCommand,
  formatSetVolumeCommand,
  parseVolumeStatus,
  parseMuteStatus,
} from "./format";
import { ControlPreferences } from "./preferences";

export async function sendControl(
  preferences: ControlPreferences,
  command: DenonCommand,
) {
  if (command !== DENON_COMMANDS.volumeUp) {
    return sendCommand(preferences, command);
  }

  await sendVolumeSteps(preferences, 1);
}

export async function sendVolumeSteps(
  preferences: ControlPreferences,
  steps: number,
) {
  if (!steps) return;
  // An absolute target keeps concurrent increases within the configured limit.
  const [reply] = await sendCommands(preferences, [DENON_COMMANDS.queryVolume]);
  const level = parseVolumeStatus(reply);
  if (level === null) throw new Error("Could not read the current volume");
  if (steps > 0 && level >= preferences.maxSetVolume) {
    throw new Error(`Volume limit reached (${preferences.maxSetVolume})`);
  }
  const target =
    steps > 0
      ? Math.min(level + steps, preferences.maxSetVolume)
      : Math.max(0, level + steps);
  if (target === level) return;
  await sendCommand(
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
