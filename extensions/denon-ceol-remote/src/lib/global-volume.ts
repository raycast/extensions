import { environment } from "@raycast/api";
import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  rmdir,
  writeFile,
} from "node:fs/promises";
import { join, basename } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { lock } from "proper-lockfile";
import { VOLUME_PAUSE_MS } from "./volume-batch";

export function volumeDirectory(receiver: { host: string; port: number }) {
  return join(
    environment.supportPath,
    "volume-" + encodeURIComponent(receiver.host) + "-" + receiver.port,
  );
}

export async function withVolumeLock<T>(
  dir: string,
  work: () => Promise<T>,
  ticket?: string,
) {
  if (!ticket) await mkdir(dir, { recursive: true });
  const release = await lock(dir, {
    retries: { retries: 25, minTimeout: 20, maxTimeout: 100 },
    stale: 5000,
  }).catch(async (error) => {
    // A timed-out launch must not contribute to a later volume change.
    if (ticket) await rmdir(join(dir, ticket)).catch(() => {});
    throw error;
  });
  try {
    // A direct picker, inline or menu change supersedes pending shortcut feedback.
    if (!ticket) await rm(join(dir, "latest-shortcut"), { force: true });
    return await work();
  } finally {
    await release();
  }
}

// Raycast launches each global hotkey independently. An empty, uniquely named
// directory records a press atomically, even while another launch is sending.
export async function batchGlobalVolume(
  dir: string,
  step: number,
  send: (steps: number) => Promise<void>,
) {
  await mkdir(dir, { recursive: true });
  const direction = step > 0 ? "up" : "down";
  const started = Date.now();
  const ticket = basename(
    await mkdtemp(join(dir, `${started}-${direction}-${Math.abs(step)}-`)),
  );
  while (Date.now() - started < VOLUME_PAUSE_MS && Date.now() >= started) {
    await wait(VOLUME_PAUSE_MS - (Date.now() - started));
  }
  return withVolumeLock(
    dir,
    async () => {
      const entries = (await readdir(dir)).filter((name) =>
        /^\d+-(up|down)-(?:(?:[1-9]|[1-5]\d|60)-)?\w{6}$/.test(name),
      );
      if (!entries.includes(ticket)) return false;
      const now = Date.now();
      const presses = entries.map((name) => {
        const [time, direction, count, suffix] = name.split("-");
        const magnitude = suffix ? Number(count) : 1;
        return {
          time: Number(time),
          step: direction === "up" ? magnitude : -magnitude,
        };
      });
      // The most recent launch will collect the batch after the quiet period.
      if (
        presses.some(({ time }) => time <= now && now - time < VOLUME_PAUSE_MS)
      )
        return false;
      // Consume before sending so a timeout can never cause a duplicate step.
      await Promise.all(entries.map((name) => rmdir(join(dir, name))));
      // A long burst can outlive the stale timeout. Only a gap between
      // presses indicates an abandoned batch from a previous launch.
      let steps = 0;
      let previous = 0;
      for (const { time, step } of presses.sort((a, b) => a.time - b.time)) {
        if (time > now) continue;
        if (time - previous >= 3000) steps = 0;
        steps += step;
        previous = time;
      }
      if (!steps) return false;
      // Reuse the batch owner's ticket across independent Raycast launches.
      // Check it after readback and menu refresh, outside the write lock.
      const latest = join(dir, "latest-shortcut");
      await writeFile(latest, ticket);
      await send(steps);
      return async () =>
        (await readFile(latest, "utf8").catch(() => null)) === ticket;
    },
    ticket,
  );
}
