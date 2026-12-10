import net from "node:net";
import { countOf } from "@chrismessina/raycast-kit/plural";
import type { DiscoveredHeater } from "./discovery";
import type { HeaterErrorCode } from "./errors";
import { HEATER_ERROR_MESSAGE } from "./errors";

/**
 * Pure helpers for the Ballu Doctor command. No @raycast/api here, and no value from the settings is ever returned.
 * The one exception is findHeaterOutcome's detail, which shows the address discovery found: the owner wants it on
 * screen. Its summary, which goes into Copy Diagnostics, never holds an address.
 */

export type FieldResult = { ok: true; detail: string } | { ok: false; message: string };

export interface SettingsResult {
  ok: boolean;
  id: FieldResult;
  key: FieldResult;
  ip: FieldResult;
}

export const PUBLIC_ADDRESS_HINT =
  "This looks like a public address. Use the heater's address from your router, not the IP shown in Smart Life.";

function ipv4Octets(ip: string): number[] | undefined {
  const parts = ip.split(".");
  if (parts.length !== 4) return undefined;
  const octets: number[] = [];
  for (const part of parts) {
    if (!/^(0|[1-9]\d{0,2})$/.test(part)) return undefined;
    const n = Number(part);
    if (n > 255) return undefined;
    octets.push(n);
  }
  return octets;
}

/** True only for a well-formed IPv4 address in 10/8, 172.16/12 or 192.168/16. */
export function isPrivateIPv4(ip: string): boolean {
  const o = ipv4Octets(ip);
  if (!o) return false;
  return o[0] === 10 || (o[0] === 172 && o[1] >= 16 && o[1] <= 31) || (o[0] === 192 && o[1] === 168);
}

export function validateSettings({ id, key, ip }: { id: string; key: string; ip: string }): SettingsResult {
  const idResult: FieldResult = /^[A-Za-z0-9]{20,22}$/.test(id)
    ? { ok: true, detail: `set (${countOf(id.length, "char")})` }
    : {
        ok: false,
        message: `Device ID looks wrong (${countOf(id.length, "char")}). It should be 20 to 22 letters and digits. Copy it again from Tuya's console (Devices, All Devices) into the Device ID preference.`,
      };

  const keyResult: FieldResult =
    key.length === 16
      ? { ok: true, detail: "set (16 chars)" }
      : {
          ok: false,
          message: `Local Key looks wrong (${countOf(key.length, "char")}). It should be exactly 16 characters. Copy it again from Tuya's developer platform into the Local Key preference.`,
        };

  let ipResult: FieldResult;
  if (ip === "") {
    ipResult = { ok: true, detail: "not set (will find automatically)" };
  } else if (!ipv4Octets(ip)) {
    ipResult = {
      ok: false,
      message:
        "IP Address isn't a valid IPv4 address. Enter the heater's address from your router, such as 192.168.1.50.",
    };
  } else if (!isPrivateIPv4(ip)) {
    ipResult = { ok: false, message: `IP Address: ${PUBLIC_ADDRESS_HINT}` };
  } else {
    ipResult = { ok: true, detail: "set (private address)" };
  }

  return { ok: idResult.ok && keyResult.ok && ipResult.ok, id: idResult, key: keyResult, ip: ipResult };
}

export type ProbeResult = { ok: true; ms: number } | { ok: false; reason: "timeout" | "error"; ms: number };

/** Opens a plain TCP connection and closes it at once. Never rejects. */
export function probeTcp(ip: string, port: number, timeoutMs: number): Promise<ProbeResult> {
  return new Promise((resolve) => {
    const started = performance.now();
    const socket = new net.Socket();
    let settled = false;
    const finish = (result: ProbeResult) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve(result);
    };
    socket.setTimeout(timeoutMs);
    socket.once("connect", () => finish({ ok: true, ms: performance.now() - started }));
    socket.once("timeout", () => finish({ ok: false, reason: "timeout", ms: performance.now() - started }));
    socket.once("error", () => finish({ ok: false, reason: "error", ms: performance.now() - started }));
    socket.connect(port, ip);
  });
}

/**
 * Which Doctor row a failed state read belongs to: "unreachable" is a network problem, "bad-response" means the key
 * and protocol worked but the reply wasn't understood, and anything else points at the key or protocol.
 */
export function classifyReadError(code: HeaterErrorCode): "network" | "key" | "response" {
  if (code === "unreachable" || code === "not-found") return "network";
  return code === "bad-response" ? "response" : "key";
}

export const NOT_ANSWERED_MESSAGE = "Your network didn't answer the search. Using the IP Address you set.";

export interface FindOutcome {
  status: "pass" | "fail" | "warn";
  /** The address the later checks use. Undefined when there is none, so they are skipped. */
  ip?: string;
  /** Set only when the heater was found somewhere other than the IP Address preference, for "Copy Found IP Address". */
  foundIp?: string;
  foundAutomatically: boolean;
  /** Undefined when no IP Address is set. */
  matchesSaved?: boolean;
  /** Markdown for the detail pane. May show the found address. */
  detail: string;
  /** For Copy Diagnostics. Never holds an address. */
  summary: string;
}

/** What the Find Heater check reports, given what discovery found and the IP Address preference ("" when unset). */
export function findHeaterOutcome(found: DiscoveredHeater | undefined, savedIp: string): FindOutcome {
  const matchesSaved = found && savedIp ? found.ip === savedIp : undefined;
  const summary = [
    `Found automatically: ${found ? "yes" : "no"}`,
    `Matches saved: ${matchesSaved === undefined ? "no IP Address set" : matchesSaved ? "yes" : "no"}`,
  ].join(" · ");
  const base = { foundAutomatically: Boolean(found), matchesSaved, summary };

  if (found && matchesSaved === false) {
    return {
      ...base,
      status: "fail",
      foundIp: found.ip,
      detail: `## Heater found at a different address\n\nYour heater is at ${found.ip}, but IP Address is set to a different address. Clear IP Address to find it automatically, or set it to ${found.ip}.`,
    };
  }
  if (found) {
    const version = found.version ? ` (protocol ${found.version})` : "";
    return {
      ...base,
      status: "pass",
      ip: found.ip,
      detail: `## Heater found\n\nFound your heater at ${found.ip}${version}.`,
    };
  }
  if (savedIp) {
    return { ...base, status: "warn", ip: savedIp, detail: `## Search didn't answer\n\n${NOT_ANSWERED_MESSAGE}` };
  }
  return { ...base, status: "fail", detail: `## Heater not found\n\n${HEATER_ERROR_MESSAGE["not-found"]}` };
}
