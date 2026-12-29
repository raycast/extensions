import { macAddress } from "./address";
import { Answer, DeviceDetail } from "./documents";
import { NetfoxFailure } from "./failure";
import type { Outcome } from "./remembered";

/** A device as a list knows it, with when its ports were read, or the one port it is listed under. */
export type Who = {
  name: string;
  ipv4: string | null;
  /** Demo Mode masks its second half, and Netfox 0.64 gives none for the exposed services. */
  mac: string | null;
} & ({ portsReadAt: number | null } | { port: number; readAt: number | null });

/**
 * The details of that device, and of no other. Its MAC stays with it. Without one it is asked for
 * by address, which can have passed to another device since, then by name, which another can have:
 * an answer counts only when it is about the same device.
 */
export async function askWho(
  who: Who,
  ask: (operand: string) => Promise<Outcome<DeviceDetail>>,
): Promise<Outcome<DeviceDetail>> {
  const known = macAddress(who.mac);
  const misses: NetfoxFailure[] = [];
  for (const operand of known ? [known] : [who.ipv4, who.name]) {
    if (!operand) continue;
    const outcome = await ask(operand);
    if (outcome.failure) {
      if (outcome.failure.kind !== "noDevice" && outcome.failure.kind !== "severalDevices") return outcome;
      misses.push(outcome.failure);
      continue;
    }
    const found = identify(who, outcome.answer);
    if (found === "same") return outcome;
    misses.push(new NetfoxFailure(found === "another" ? "noDevice" : "staleList"));
  }
  // the same miss each time says why: Netfox has forgotten it, or cannot tell two apart, and a fresh list would not help
  const isOne = misses.every(({ kind }) => kind === misses[0].kind);
  return { answer: null, failure: isOne ? misses.at(-1)! : new NetfoxFailure("staleList") };
}

function identify(who: Who, detail: Answer<DeviceDetail>): "same" | "another" | "unproven" {
  const isNamesake = detail.device.name === who.name;
  // a machine has an address and a MAC for each of its connections, and which one a list shows can change
  const holders = [detail.device, ...detail.connections];
  const macs = holders.flatMap(({ mac }) => mac ?? []);
  if (who.mac && macs.length > 0) {
    const alike = macs.map((mac) => compare(who.mac!, mac));
    if (alike.includes("same")) return "same";
    if (!alike.includes("unproven")) return "another";
    return isNamesake ? "same" : "unproven";
  }
  // one known by its name alone has none in the list, and none here
  const hasItsAddress =
    who.ipv4 === null ? holders.every(({ ipv4 }) => ipv4 === null) : holders.some(({ ipv4 }) => ipv4 === who.ipv4);
  const isSame = isNamesake && (isSameReading(who, detail) || (hasNoReading(who, detail) && hasItsAddress));
  return isSame ? "same" : "unproven";
}

/** Two MACs, either of them masked or not: the half that is left can tell two devices apart, and no more. */
function compare(one: string, other: string): "same" | "different" | "unproven" {
  const [a, b] = [one, other].map((mac) => mac.toUpperCase().split(":"));
  const isHidden = (index: number) => a[index] === "**" || b[index] === "**";
  if (a.length !== b.length || a.some((pair, index) => pair !== b[index] && !isHidden(index))) return "different";
  return a.some((_, index) => isHidden(index)) ? "unproven" : "same";
}

/**
 * Whether both answers rest on the same reading of its ports. Under a port, a list has that port's
 * reading: on a machine with two connections it can be either's, and the details have the latest.
 */
function isSameReading(who: Who, { device, ports }: DeviceDetail): boolean {
  if ("portsReadAt" in who) return who.portsReadAt !== null && who.portsReadAt === device.portsReadAt;
  const latest = ports?.find(({ port }) => port === who.port)?.readAt ?? null;
  const [oldest, listed] = [device.portsReadAt, who.readAt];
  return oldest !== null && listed !== null && latest !== null && oldest <= listed && listed <= latest;
}

/**
 * Never scanned, in the list and now, or never though listed under a port: Netfox knows an Echo by
 * three it finds without a scan. A device listed at risk always was. Demo Mode's samples are
 * stamped each time they are read, so they have no reading either.
 */
const hasNoReading = (who: Who, { device, demoMode, asOf }: Answer<DeviceDetail>) =>
  device.portsReadAt === null ? "port" in who || who.portsReadAt === null : demoMode && asOf - device.portsReadAt <= 1;
