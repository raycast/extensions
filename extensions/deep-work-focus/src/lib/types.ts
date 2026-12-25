import type { LaunchOptions } from "raycast-cross-extension";

export type Rules = {
  apps: string[];
  sites: string[];
};

export type Category = Rules & {
  id: string;
  name: string;
  builtin: boolean;
};

export type Mode = "block" | "allow";

export type Config = Rules & {
  goal: string;
  durationMin: number | null;
  mode: Mode;
  categoryIds: string[];
  exclusions?: Rules;
  curtain: boolean;
};

export type Preset = {
  id: string;
  name: string;
  config: Config;
  /** Optional art override; absent means use extension preferences. */
  art?: Art;
};

export type ArtIntervalSec = 60 | 180 | 300 | 600;

export type Art = {
  folder: string | null;
  museum: boolean;
  intervalSec: ArtIntervalSec;
  /** Museum search theme/prompt. Empty = default curated mix. */
  theme?: string;
};

export type Plan = {
  config: Config;
  effective: Rules;
  art: Art;
};

export type Phase = "running" | "paused" | "completed" | "canceled";

export type EndReason = "expired" | "complete" | "cancel" | "terminated";

export type State = {
  v: 1;
  id: string;
  rev: number;
  phase: Phase;
  plan: Plan;
  startedAt: number;
  accumulatedMs: number;
  runningSince: number | null;
  endsAt: number | null;
  snoozeUntil: number | null;
  blockedCount: number;
  endedAt: number | null;
  reason: EndReason | null;
  curtainVisible: boolean;
  warnings: string[];
};

export type EventName = "onStart" | "onPause" | "onResume" | "onComplete" | "onCancel" | "onBlock";

export type EventV1 = {
  v: 1;
  eventId: string;
  sessionId: string;
  rev: number;
  at: number;
  event: EventName;
  goal: string;
  elapsedMs: number;
  blockedCount: number;
  resource?: "app" | "site";
};

export type Target =
  | { kind: "extension"; ownerOrAuthorName: string; extensionName: string; name: string }
  | { kind: "deeplink"; url: string }
  | { kind: "shortcut"; name: string }
  | { kind: "applescript" | "shell"; source: string };

export type Hook = {
  id: string;
  name: string;
  enabled: boolean;
  event: EventName;
  target: Target;
};

export type Catalog = {
  v: 1;
  rev: number;
  categories: Category[];
  presets: Preset[];
  hooks: Hook[];
};

export type Op =
  | { op: "start"; plan: Plan }
  | { op: "edit"; plan: Plan; expectedRev: number }
  | { op: "pause" | "resume" | "complete" | "cancel" | "snooze" }
  | { op: "curtain"; enabled: boolean };

export type RequestV1 = Op & {
  v: 1;
  requestId: string;
  sessionId: string;
  expiresAt: number;
};

export type Failure = "invalid" | "busy" | "stale" | "idle" | "expired" | "permission" | "unavailable";

export type Ack = {
  v: 1;
  requestId: string;
} & ({ ok: true; state: State } | { ok: false; error: Failure });

export type Health = {
  id: string;
  pid: number;
  at: number;
};

export type ApiActionStart = {
  action: "start";
  presetId?: string;
  config?: Config;
};

export type ApiActionControl = {
  action: "stop" | "complete" | "cancel" | "toggle" | "pause" | "resume" | "status";
};

export type ApiContext = {
  v: 1;
  requestId: string;
  callbackLaunchOptions?: LaunchOptions;
} & (ApiActionStart | ApiActionControl);

export type Status = {
  id: string;
  phase: Phase;
  endsAt: number | null;
  elapsedMs: number;
  blockedCount: number;
  snoozeUntil: number | null;
  curtainVisible: boolean;
};

export type ResultV1 = {
  v: 1;
  requestId: string;
} & ({ ok: true; status: Status | null } | { ok: false; error: Failure });

export type HookDeliveryStatus = "claimed" | "succeeded" | "failed";

export type HookDeliveryRecord = {
  v: 1;
  eventId: string;
  hookId: string;
  hookName: string;
  event: EventName;
  status: HookDeliveryStatus;
  at: number;
  finishedAt: number | null;
  error: string | null;
};

export type ExtensionPreferences = {
  artFolder?: string;
  museumArt?: boolean;
  artInterval?: string;
  artTheme?: string;
  artPrompt?: string;
  sessionLog?: boolean;
  logFolder?: string;
};
