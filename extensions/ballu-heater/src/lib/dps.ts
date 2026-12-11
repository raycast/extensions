import { HeaterError } from "./errors";

export const DP = {
  power: "1",
  tempSetC: "2",
  tempCurrentC: "3",
  mode: "4",
  level: "5",
  lock: "7",
  lightOff: "10",
  workState: "11",
  workPower: "12",
  unit: "13",
  tempSetF: "14",
  tempCurrentF: "15",
  timer: "19",
  timerLeft: "20",
  roomSize: "102",
  mute: "104",
} as const;

export type Mode = "comfort" | "eco" | "boost";
export type Level = "level_1" | "level_2";
export type Timer = "cancel" | "1h" | "2h" | "3h" | "4h" | "5h" | "6h";
export type RoomSize = "Small" | "Medium" | "Large" | "ExtraLarge";
export type Unit = "f" | "c";
export type RawDps = Record<string, unknown>;

export interface HeaterState {
  power: boolean;
  mode: Mode;
  level: Level;
  lock: boolean;
  displayLight: boolean; // displayLight = !DP10
  heating: boolean;
  watts: number;
  unit: Unit;
  target: number; // in the heater's unit
  room: number; // in the heater's unit
  timer: Timer;
  timerLeftMinutes: number;
  roomSize: RoomSize;
  mute: boolean;
}

export const MODE_LABEL: Record<Mode, string> = { comfort: "Comfort", eco: "Eco", boost: "Boost" };
export const LEVEL_LABEL: Record<Level, string> = { level_1: "750 W", level_2: "1500 W" };
export const TIMER_LABEL: Record<Timer, string> = {
  cancel: "Off",
  "1h": "1 h",
  "2h": "2 h",
  "3h": "3 h",
  "4h": "4 h",
  "5h": "5 h",
  "6h": "6 h",
};

function required<T>(dps: RawDps, dp: string, guard: (v: unknown) => v is T): T {
  const value = dps[dp];
  if (!guard(value)) throw new HeaterError("bad-response");
  return value;
}

const isBool = (v: unknown): v is boolean => typeof v === "boolean";
const isOneOf =
  <T extends string>(options: readonly T[]) =>
  (v: unknown): v is T =>
    typeof v === "string" && (options as readonly string[]).includes(v);

const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

const MODES = Object.keys(MODE_LABEL) as Mode[];
const LEVELS = Object.keys(LEVEL_LABEL) as Level[];
const TIMERS = Object.keys(TIMER_LABEL) as Timer[];
const ROOM_SIZES: RoomSize[] = ["Small", "Medium", "Large", "ExtraLarge"];

const ALWAYS_REQUIRED = [
  DP.power,
  DP.mode,
  DP.level,
  DP.lock,
  DP.lightOff,
  DP.workState,
  DP.workPower,
  DP.unit,
  DP.timer,
  DP.timerLeft,
  DP.roomSize,
  DP.mute,
];

/**
 * Whether every DP parseState requires is present, including the target and room pair for the heater's unit. Only
 * presence is checked: an invalid value still reaches parseState and fails it. An unknown unit counts as complete
 * so parseState can reject it.
 */
export function isCompleteSnapshot(dps: RawDps): boolean {
  if (!ALWAYS_REQUIRED.every((dp) => dp in dps)) return false;
  const unit = dps[DP.unit];
  if (unit === "f") return DP.tempSetF in dps && DP.tempCurrentF in dps;
  if (unit === "c") return DP.tempSetC in dps && DP.tempCurrentC in dps;
  return true;
}

export function parseState(dps: RawDps): HeaterState {
  const unit = required(dps, DP.unit, isOneOf<Unit>(["f", "c"]));
  const celsius = unit === "c";

  return {
    power: required(dps, DP.power, isBool),
    mode: required(dps, DP.mode, isOneOf(MODES)),
    level: required(dps, DP.level, isOneOf(LEVELS)),
    lock: required(dps, DP.lock, isBool),
    displayLight: !required(dps, DP.lightOff, isBool),
    heating: required(dps, DP.workState, isOneOf(["heating", "standby"] as const)) === "heating",
    watts: required(dps, DP.workPower, isNum),
    unit,
    target: required(dps, celsius ? DP.tempSetC : DP.tempSetF, isNum),
    room: required(dps, celsius ? DP.tempCurrentC : DP.tempCurrentF, isNum),
    timer: required(dps, DP.timer, isOneOf(TIMERS)),
    timerLeftMinutes: required(dps, DP.timerLeft, isNum),
    roomSize: required(dps, DP.roomSize, isOneOf(ROOM_SIZES)),
    mute: required(dps, DP.mute, isBool),
  };
}
