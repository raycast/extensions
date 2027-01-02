import { closeMainWindow, getPreferenceValues, open } from "@raycast/api";
import { execFile } from "node:child_process";
import { isIP } from "node:net";
import type { Server } from "./types";

const USER = /^[a-z_][\w.-]*$/i;

export function serverAddress(server: Pick<Server, "management_address" | "ip_address" | "ipv6_address">): string {
  const address = server.management_address || server.ip_address || server.ipv6_address;
  if (!address || !isIP(address)) throw new Error("This server has no IP address yet");
  return address;
}

function checkUser(user: string): string {
  if (!USER.test(user)) throw new Error(`"${user}" is not a valid SSH user`);
  return user;
}

export const sshCommand = (user: string, address: string) => `ssh ${checkUser(user)}@${address}`;

export const sshUrl = (user: string, address: string) =>
  `ssh://${checkUser(user)}@${isIP(address) === 6 ? `[${address}]` : address}`;

export async function openSsh(user: string, address: string): Promise<void> {
  await open(sshUrl(user, address), getPreferenceValues<Preferences>().terminal);
  await closeMainWindow();
}

export type PingResult = { received: number; sent: number; averageMs?: number };

export function parsePing(output: string): PingResult {
  const counts = output.match(/(\d+) packets transmitted, (\d+) packets received/);
  if (!counts) throw new Error("Could not ping the server");
  const average = output.match(/= [\d.]+\/([\d.]+)\//);
  return { sent: Number(counts[1]), received: Number(counts[2]), averageMs: average ? Number(average[1]) : undefined };
}

export function ping(address: string): Promise<PingResult> {
  const program = isIP(address) === 6 ? "/sbin/ping6" : "/sbin/ping";
  return new Promise((resolve, reject) => {
    // ping exits with an error when nothing answers, but still prints the counts
    execFile(program, ["-c", "4", "-i", "0.3", address], { timeout: 20_000 }, (_error, stdout) => {
      try {
        resolve(parsePing(stdout));
      } catch (error) {
        reject(error);
      }
    });
  });
}
