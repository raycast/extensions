import { Device } from "./documents";
import type { Store } from "./remembered";

/**
 * What is new since the last look. Only times are kept, never a name or an address: a device is
 * new when Netfox first saw it after the person last looked (`firstSeen`).
 */
export type Look = {
  /** What joined from here on is new in this look. */
  since: number;
  /** When this look began. */
  began: number;
  /** When it last showed something: the menu bar counts from here. */
  at: number;
};

/** Closing the command and opening it again within ten minutes is the same look: its news stay news. */
export const SAME_LOOK = 10 * 60;

/** Everything up to `now` has been seen. The first look too: a whole network is not news. */
export const allSeen = (now: number): Look => ({ since: now, began: now, at: now });

/** The look after the list is shown at `now`, the answer's own time. */
export function lookAt(previous: Look | null, now: number): Look {
  if (!previous) return allSeen(now);
  // a clock set back must not hide what joins from now on
  if (now < previous.at) return { since: Math.min(previous.since, now), began: now, at: now };
  if (now - previous.began < SAME_LOOK) return { ...previous, at: now };
  return { since: previous.at, began: now, at: now };
}

/**
 * The devices first seen from `epoch` on, latest first. This Mac is no news, and a device seen in
 * the very second of the look counts: shown twice is better than missed.
 */
export const newSince = (devices: Device[], epoch: number) =>
  byArrival(devices).filter((device) => device.firstSeen !== null && device.firstSeen >= epoch);

/** The devices in the order they joined, latest first, without this Mac and those with no date. */
export const byArrival = (devices: Device[]) =>
  devices
    .filter((device) => !device.thisMac && device.firstSeen !== null)
    .sort((a, b) => (b.firstSeen ?? 0) - (a.firstSeen ?? 0));

// Demo Mode can invent devices: a look at those is not a look at the network
const keyOf = (demoMode: boolean) => (demoMode ? "look.demo" : "look");

export async function storedLook(store: Store, demoMode: boolean): Promise<Look | null> {
  try {
    const look = JSON.parse((await store.getItem(keyOf(demoMode))) ?? "null") as Look | null;
    return look && [look.since, look.began, look.at].every(Number.isFinite) ? look : null;
  } catch {
    return null;
  }
}

export async function keepLook(store: Store, demoMode: boolean, look: Look): Promise<Look> {
  await store.setItem(keyOf(demoMode), JSON.stringify(look));
  return look;
}

/** For a command that has its answer already: on a full disk the look is not kept, and the answer still shows. */
export const tryToKeepLook = (store: Store, demoMode: boolean, look: Look): Promise<Look> =>
  keepLook(store, demoMode, look).catch(() => look);
