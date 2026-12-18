import type { Destination } from "./destinations";
import type { PortRef } from "./model";

/**
 * `updatedId` is true when the port was found by name at a new uniqueId, so the caller should
 * persist that id; the actual write is deferred to the storage/UI layer.
 */
export type PortMatch = { status: "matched"; uniqueId: number; updatedId: boolean } | { status: "unavailable" };

/**
 * Resolves a device's stored `PortRef` against the currently-listed destinations, trying the
 * stored id first, then the name. CoreMIDI remembers unplugged gear and short names repeat across interfaces, so an
 * offline destination is never a match and an ambiguous name (several online with the same name) is
 * treated as unavailable rather than guessed at.
 */
export function matchDevicePort(destinations: Destination[], portRef: PortRef): PortMatch {
  const online = destinations.filter(({ isOnline }) => isOnline);

  const byId = online.find(({ uniqueId }) => uniqueId === portRef.uniqueId);
  if (byId) {
    return { status: "matched", uniqueId: byId.uniqueId, updatedId: false };
  }

  const byName = online.filter(({ displayName }) => displayName === portRef.displayName);
  if (byName.length === 1) {
    return { status: "matched", uniqueId: byName[0].uniqueId, updatedId: true };
  }

  return { status: "unavailable" };
}
