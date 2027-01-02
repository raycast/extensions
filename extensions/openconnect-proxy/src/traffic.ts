import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execute = promisify(execFile);
type Counters = { received: number; sent: number; time: number };
export type Speed = { down: number; up: number };

// Follow the listener to its parent rather than selecting a VPN by name.
// This also works with running tunnels started before the monitor was installed.
export function tunnelPid(listeners: string) {
  const matches = listeners.split(/^p\d+$/m).filter((entry) => /^cocproxy$/m.test(entry));
  if (matches.length !== 1) return;
  return matches[0].match(/^R([1-9]\d*)$/m)?.[1];
}

export function counters(csv: string, pid: string, time: number): Counters | undefined {
  const lines = csv.trim().split(/\r?\n/);
  const columns = lines[0].split(",");
  const row = lines.find((line) => line.startsWith(`openconnect.${pid},`))?.split(",");
  if (!row) return;
  const received = row[columns.indexOf("bytes_in")];
  const sent = row[columns.indexOf("bytes_out")];
  if (!/^\d+$/.test(received) || !/^\d+$/.test(sent)) return;
  return { received: Number(received), sent: Number(sent), time };
}

export function rate(previous: Counters, current: Counters): Speed | undefined {
  const seconds = (current.time - previous.time) / 1000;
  const down = current.received - previous.received;
  const up = current.sent - previous.sent;
  if (seconds <= 0 || seconds > 4 || down < 0 || up < 0) return;
  return { down: down / seconds, up: up / seconds };
}

export function monitorTunnel(port: string, update: (speed?: Speed) => void) {
  const controller = new AbortController();
  const options = { timeout: 1800, signal: controller.signal };
  let previous: Counters | undefined;
  let pid: string | undefined;
  let running = false;
  async function sample() {
    if (running) return;
    running = true;
    try {
      if (!pid) {
        const { stdout } = await execute(
          "/usr/sbin/lsof",
          ["-nP", "-a", `-iTCP@127.0.0.1:${port}`, "-sTCP:LISTEN", "-FpcR"],
          options,
        );
        pid = tunnelPid(stdout);
      }
      if (!pid) throw new Error("No matching tunnel");
      const { stdout } = await execute(
        "/usr/bin/nettop",
        ["-n", "-P", "-x", "-L", "1", "-p", pid, "-J", "bytes_in,bytes_out"],
        options,
      );
      const current = counters(stdout, pid, performance.now());
      if (!current) throw new Error("No tunnel counters");
      if (!controller.signal.aborted) update(previous && rate(previous, current));
      previous = current;
    } catch {
      previous = undefined;
      pid = undefined;
      if (!controller.signal.aborted) update();
    } finally {
      running = false;
    }
  }
  void sample();
  const timer = setInterval(sample, 1000);
  return () => {
    clearInterval(timer);
    controller.abort();
  };
}
