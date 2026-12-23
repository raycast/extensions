import { mkdir, mkdtemp, readdir, rmdir } from "node:fs/promises";
import { join, basename } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { lock } from "proper-lockfile";
import { VOLUME_PAUSE_MS } from "./volume-batch";

// Raycast launches each global hotkey independently. An empty, uniquely named
// directory records a press atomically, even while another launch is sending.
export async function batchGlobalVolume(
  supportPath: string,
  receiver: string,
  step: number,
  send: (steps: number) => Promise<void>,
) {
  const dir = join(supportPath, "volume-" + receiver);
  await mkdir(dir, { recursive: true });
  const direction = step > 0 ? "up" : "down";
  const started = Date.now();
  const ticket = basename(
    await mkdtemp(join(dir, `${started}-${direction}-${Math.abs(step)}-`)),
  );
  while (Date.now() - started < VOLUME_PAUSE_MS && Date.now() >= started) {
    await wait(VOLUME_PAUSE_MS - (Date.now() - started));
  }
  const release = await lock(dir, {
    retries: { retries: 25, minTimeout: 20, maxTimeout: 100 },
    stale: 5000,
  }).catch(async (error) => {
    // A timed-out launch must not contribute to a later volume change.
    await rmdir(join(dir, ticket)).catch(() => {});
    throw error;
  });
  try {
    const entries = (await readdir(dir)).filter((name) =>
      /^\d+-(up|down)-(?:(?:[1-9]|[1-5]\d|60)-)?\w{6}$/.test(name),
    );
    if (!entries.includes(ticket)) return;
    const now = Date.now();
    const presses = entries.map((name) => {
      const [time, direction, count, suffix] = name.split("-");
      const magnitude = suffix ? Number(count) : 1;
      return {
        age: now - Number(time),
        step: direction === "up" ? magnitude : -magnitude,
      };
    });
    // The most recent launch will collect the batch after the quiet period.
    if (presses.some(({ age }) => age >= 0 && age < VOLUME_PAUSE_MS)) return;
    // Consume before sending so a timeout can never cause a duplicate step.
    await Promise.all(entries.map((name) => rmdir(join(dir, name))));
    const steps = presses.reduce(
      (sum, { age, step }) => (age >= 0 && age < 3000 ? sum + step : sum),
      0,
    );
    if (steps) await send(steps);
  } finally {
    await release();
  }
}
