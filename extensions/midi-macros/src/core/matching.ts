import type { Destination } from "./destinations";
import type { Device, PortRef } from "./model";

/**
 * `updatedId` is true when the port was found by name at a new uniqueId, so the caller should
 * persist that id; the actual write is deferred to the storage/UI layer.
 */
export type PortMatch = { status: "matched"; uniqueId: number; updatedId: boolean } | { status: "unavailable" };

/**
 * Resolves a device's stored `PortRef` against the currently-listed destinations: unique ID first,
 * then an unambiguous display name. Never guess.
 *
 * The name fallback only applies when the saved id is not listed at all, which is what happens when
 * CoreMIDI renumbers a port. CoreMIDI remembers unplugged gear, so a saved id that is listed but
 * offline means that gear is unplugged: a same-name port is then some other device, and sending to
 * it would play the wrong gear. An ambiguous name (several online with the same name) is
 * unavailable too.
 */
export function matchDevicePort(destinations: Destination[], portRef: PortRef): PortMatch {
  const saved = destinations.find(({ uniqueId }) => uniqueId === portRef.uniqueId);
  if (saved !== undefined) {
    return saved.isOnline
      ? { status: "matched", uniqueId: saved.uniqueId, updatedId: false }
      : { status: "unavailable" };
  }

  const byName = destinations.filter(({ isOnline, displayName }) => isOnline && displayName === portRef.displayName);
  if (byName.length === 1) {
    return { status: "matched", uniqueId: byName[0].uniqueId, updatedId: true };
  }

  return { status: "unavailable" };
}

/** A device whose port CoreMIDI renumbered, and the id it has now. */
export interface PortRemap {
  deviceId: string;
  uniqueId: number;
}

/**
 * The devices that only matched by name, at a new id. Saving these after a send means the next
 * match is by id again, so a second port that later appears with the same name cannot make the
 * device ambiguous.
 */
export function portRemaps(devices: Device[], destinations: Destination[]): PortRemap[] {
  return devices.flatMap((device) => {
    const match = matchDevicePort(destinations, device.port);
    return match.status === "matched" && match.updatedId ? [{ deviceId: device.id, uniqueId: match.uniqueId }] : [];
  });
}

/** Returns `devices` with each remapped port's id replaced. Remaps for unknown devices are ignored. */
export function applyPortRemaps(devices: Device[], remaps: PortRemap[]): Device[] {
  const byId = new Map(remaps.map(({ deviceId, uniqueId }) => [deviceId, uniqueId]));
  return devices.map((device) => {
    const uniqueId = byId.get(device.id);
    return uniqueId === undefined ? device : { ...device, port: { ...device.port, uniqueId } };
  });
}
