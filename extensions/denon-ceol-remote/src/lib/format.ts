export type PowerStatus = "on" | "standby" | "unknown";

export interface DenonStatus {
  power: PowerStatus;
  volume: number | null;
  muted: boolean | null;
  input?: string;
}

export const DENON_INPUT_OPTIONS = [
  {
    label: "Internet Radio",
    value: "IRADIO",
    description: "DRA-N5 and RCD-N8",
  },
  {
    label: "Music Server",
    value: "SERVER",
    description: "DRA-N5 and RCD-N8",
  },
  {
    label: "Spotify",
    value: "SPOTIFY",
    description: "DRA-N5 and RCD-N8",
  },
  {
    label: "iPod",
    value: "IPOD",
    description: "DRA-N5 and RCD-N8",
  },
  {
    label: "USB",
    value: "USB",
    description: "DRA-N5 and RCD-N8",
  },
  {
    label: "Analog In",
    value: "AUXB",
    description: "DRA-N5: Analog In; RCD-N8: Analog In 1",
  },
  {
    label: "Digital In",
    value: "AUXD",
    description: "DRA-N5 and RCD-N8",
  },
  {
    label: "Portable In",
    value: "PORTABLE_IN",
    description: "DRA-N5 and RCD-N8",
  },
  {
    label: "CD",
    value: "CD",
    description: "RCD-N8 only",
  },
  {
    label: "FM",
    value: "FM",
    description: "RCD-N8 only",
  },
  {
    label: "AM",
    value: "AM",
    description: "RCD-N8 JP only",
  },
  {
    label: "DAB",
    value: "DAB",
    description: "RCD-N8 only",
  },
] as const;

export type DenonInput = (typeof DENON_INPUT_OPTIONS)[number]["value"];

export type DenonSleepTimerValue = "off" | `${number}`;

export const DENON_COMMANDS = {
  powerOn: "PWON",
  standby: "PWSTANDBY",
  volumeUp: "MVUP",
  volumeDown: "MVDOWN",
  muteOn: "MUON",
  muteOff: "MUOFF",
  queryPower: "PW?",
  queryVolume: "MV?",
  queryMute: "MU?",
  queryInput: "SI?",
} as const;

export type DenonCommand =
  | (typeof DENON_COMMANDS)[keyof typeof DENON_COMMANDS]
  | `MV${string}`
  | `SI${DenonInput}`
  | "SLPOFF"
  | `SLP${string}`;

export function withCarriageReturn(command: DenonCommand): string {
  return `${command}\r`;
}

export function parseSetVolumeInput(input: string): number {
  const normalizedInput = input.trim();

  if (!/^\d+$/.test(normalizedInput)) {
    throw new Error("Volume must be a whole number from 0 to 60");
  }

  return Number(normalizedInput);
}

export function parseSleepTimerInput(input: string): DenonSleepTimerValue {
  const normalizedInput = input.trim().toLowerCase();
  const errorMessage =
    "Sleep timer must be off or a whole number from 1 to 120";

  if (normalizedInput === "off") {
    return "off";
  }

  if (!/^\d+$/.test(normalizedInput)) {
    throw new Error(errorMessage);
  }

  const minutes = Number(normalizedInput);

  if (!Number.isInteger(minutes) || minutes < 1 || minutes > 120) {
    throw new Error(errorMessage);
  }

  return String(minutes) as DenonSleepTimerValue;
}

export function formatSetVolumeCommand(
  level: number,
  maxSetVolume: number,
): DenonCommand {
  if (!Number.isInteger(level)) {
    throw new Error("Volume must be a whole number");
  }

  if (level < 0 || level > 60) {
    throw new Error("Volume must be between 0 and 60");
  }

  if (level > maxSetVolume) {
    throw new Error(
      `Volume ${level} is above your safety maximum of ${maxSetVolume}`,
    );
  }

  return `MV${level.toString().padStart(2, "0")}`;
}

export function formatInputCommand(input: DenonInput): DenonCommand {
  return `SI${input}`;
}

export function formatSleepTimerCommand(
  minutes: DenonSleepTimerValue,
): DenonCommand {
  if (minutes === "off") {
    return "SLPOFF";
  }

  return `SLP${minutes.padStart(3, "0")}`;
}

function cleanResponse(response: string): string {
  return response.trim().toUpperCase();
}

export function parsePowerStatus(response: string): PowerStatus {
  const cleaned = cleanResponse(response);

  if (cleaned === "PWON") {
    return "on";
  }

  if (cleaned === "PWSTANDBY") {
    return "standby";
  }

  return "unknown";
}

export function parseVolumeStatus(response: string): number | null {
  const match = cleanResponse(response).match(/^MV(\d{2})$/);
  return match && Number(match[1]) <= 60 ? Number(match[1]) : null;
}

export function parseMuteStatus(response: string): boolean | null {
  const cleaned = cleanResponse(response);

  if (cleaned === "MUON") {
    return true;
  }

  if (cleaned === "MUOFF") {
    return false;
  }

  return null;
}

export function inputLabel(input?: string): string {
  if (input === "USB/IPOD") return "USB / iPod";
  return (
    DENON_INPUT_OPTIONS.find((option) => option.value === input)?.label ??
    input ??
    "Unknown"
  );
}
