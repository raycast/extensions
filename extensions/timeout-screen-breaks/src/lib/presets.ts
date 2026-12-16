import { randomUUID } from "node:crypto";
import { Timeout } from "./types";

export type TimeoutDraft = Omit<Timeout, "id" | "createdAt">;

export const DEFAULT_TIMEOUT: TimeoutDraft = {
  name: "Break",
  enabled: true,
  intervalSeconds: 45 * 60,
  breakSeconds: 30,
  message: "Step away from the screen for a moment.",
  allowSnooze: true,
  snoozeSeconds: 5 * 60,
  maxSnoozes: 2,
  allowSkip: true,
  notifyBefore: false,
  activeDays: [],
};

export interface Preset {
  title: string;
  subtitle: string;
  draft: TimeoutDraft;
}

export const PRESETS: Preset[] = [
  {
    title: "Eye Break (20-20-20)",
    subtitle: "Every 20 minutes, look 20 feet away for 20 seconds",
    draft: {
      ...DEFAULT_TIMEOUT,
      name: "Eye Break",
      intervalSeconds: 20 * 60,
      breakSeconds: 20,
      message: "Look at something about 6 meters (20 feet) away.",
      snoozeSeconds: 2 * 60,
      maxSnoozes: 3,
      notifyBefore: false,
    },
  },
  {
    title: "Stretch Break",
    subtitle: "Every hour, 5 minutes to stand up and stretch",
    draft: {
      ...DEFAULT_TIMEOUT,
      name: "Stretch Break",
      intervalSeconds: 60 * 60,
      breakSeconds: 5 * 60,
      message: "Stand up, stretch, get some water.",
      notifyBefore: true,
    },
  },
  {
    title: "Pomodoro",
    subtitle: "25 minutes of focus, 5 minutes of rest",
    draft: {
      ...DEFAULT_TIMEOUT,
      name: "Pomodoro Break",
      intervalSeconds: 25 * 60,
      breakSeconds: 5 * 60,
      message: "Pomodoro done. Rest before the next one.",
      notifyBefore: true,
      maxSnoozes: 1,
    },
  },
];

export function createTimeout(draft: TimeoutDraft): Timeout {
  return { ...draft, id: randomUUID(), createdAt: Date.now() };
}

export const WEEKDAYS = [
  { value: 1, title: "Monday" },
  { value: 2, title: "Tuesday" },
  { value: 3, title: "Wednesday" },
  { value: 4, title: "Thursday" },
  { value: 5, title: "Friday" },
  { value: 6, title: "Saturday" },
  { value: 0, title: "Sunday" },
];
