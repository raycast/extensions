import { LaunchType, LocalStorage, environment, showHUD } from "@raycast/api";
import { setTimeout } from "node:timers/promises";
import { formatMinutes, hotTier, idleMs, mutate, readSettings, update } from "./lib/tracker";

/** Which reminder was last shown, as `<since>:<tier>`, so each one is shown once per sitting stretch. */
const REMINDED_KEY = "reminded";

/** One HUD per overdue tier: 0-5, 5-15, 15-30 and 30+ minutes past the reminder. */
const NUDGES = [
  (sat: string) => `🔥 Hot seat! ${sat} sitting. Bean says stand up`,
  (sat: string) => `🔥🔥 Seat's smoking. ${sat} and counting. Up you get`,
  (sat: string) => `🔥🔥🔥 Chair's melting! ${sat} sitting. Rescue Bean`,
  (sat: string) => `🚒 ${sat} in the hot seat. Bean has called the fire department`,
];

/** Raycast's HUD has no duration option, so it's shown a few times in a row to stay up about 6 seconds. */
const HUD_REPEATS = 3;
const HUD_GAP_MS = 1800;

async function longHUD(title: string) {
  for (let i = 0; i < HUD_REPEATS; i++) {
    if (i) await setTimeout(HUD_GAP_MS);
    await showHUD(title);
  }
}

/**
 * Runs every minute in the background. It keeps tracking going (AFK and sleep detection)
 * while the widget isn't running, and shows a HUD when you've sat past your reminder,
 * then again as each overdue tier kicks in.
 */
export default async function StandReminder() {
  const manual = environment.launchType === LaunchType.UserInitiated;
  try {
    await remind(manual);
  } catch (error) {
    console.error("Stand-Up Reminder failed", error);
    // A background run has no one to tell; a manual run gets a short explanation.
    if (manual) await showHUD("Bean couldn't check the seat. Try again in a moment").catch(() => undefined);
  }
}

async function remind(manual: boolean) {
  const { remindMs, afkMs } = readSettings();
  const state = await mutate((s, now) => update(s, now, idleMs(), afkMs));
  const stretch = Date.now() - state.since;

  if (state.posture !== "sitting" || stretch < remindMs) {
    if (manual) {
      await longHUD(`Bean's watching. You're ${state.posture}, ${formatMinutes(stretch)} so far`);
    }
    return;
  }

  const tier = hotTier(stretch - remindMs);
  const key = `${state.since}:${tier}`;
  if (!manual && (await LocalStorage.getItem<string>(REMINDED_KEY)) === key) return;

  await LocalStorage.setItem(REMINDED_KEY, key);
  await longHUD(NUDGES[tier](formatMinutes(stretch)));
}
