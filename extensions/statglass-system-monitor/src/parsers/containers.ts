// Docker or Podman containers: every one with its state, and the running ones with their CPU, memory and traffic. Pure.
import { type Reading, missing, ok } from "../core/snapshot";
import { ENGINES, type Engine, isContainerId, splitExtra } from "../remote/extras.sh";

export type { Engine };

export const ENGINE_NAME: Record<Engine, string> = { docker: "Docker", podman: "Podman" };

export type Container = {
  id: string;
  name: string;
  image: string;
  /** As the engine says: running, paused, restarting, exited, created, dead. */
  state: string;
  /** Such as "Up 2 hours (healthy)" or "Exited (1) 3 hours ago". */
  status: string;
  /** Set when it stopped with an error, from the status line. */
  exitCode?: number;
  cpu?: number;
  memoryBytes?: number;
  memoryPercent?: number;
  rxBytes?: number;
  txBytes?: number;
};

export type Containers = { engine: Engine; list: Container[] };

export const NO_ENGINE = "Needs Docker or Podman";

const UNIT: Record<string, number> = {
  b: 1,
  kb: 1e3,
  mb: 1e6,
  gb: 1e9,
  tb: 1e12,
  kib: 1024,
  mib: 1024 ** 2,
  gib: 1024 ** 3,
  tib: 1024 ** 4,
};

/** "12.3MiB", "1.2kB", "0B". */
export function sizeOf(text: string | undefined): number | undefined {
  const m = /^\s*([\d.]+)\s*([a-z]*)\s*$/i.exec(text ?? "");
  if (!m) return undefined;
  const unit = UNIT[(m[2] || "b").toLowerCase()];
  const n = Number(m[1]);
  return unit && Number.isFinite(n) ? n * unit : undefined;
}

const percentOf = (text: string | undefined) => {
  const n = Number.parseFloat((text ?? "").replace("%", ""));
  return Number.isFinite(n) ? n : undefined;
};

const STOPPED = new Set([0, 130, 137, 143]);

function psRows(text: string): Container[] {
  return text.split("\n").flatMap((line): Container[] => {
    const [id, name, image, state, status] = line.split("@@");
    if (!id || !isContainerId(id.trim()) || status === undefined) return [];
    const code = /^Exited \((\d+)\)/.exec(status.trim());
    // 137 and 143 are SIGKILL and SIGTERM, how `stop` ends a container, and 130 is Ctrl-C: stopped, not failed.
    const exitCode = code && !STOPPED.has(Number(code[1])) ? Number(code[1]) : undefined;
    return [
      {
        id: id.trim(),
        // Docker lists every name, comma separated, and Podman too.
        name: name.split(",")[0].trim().replace(/^\//, ""),
        image: image.trim(),
        state: state.trim().toLowerCase(),
        status: status.trim(),
        ...(exitCode !== undefined && { exitCode }),
      },
    ];
  });
}

function addStats(list: Container[], text: string): Container[] {
  const stats = new Map<string, Partial<Container>>();
  for (const line of text.split("\n")) {
    const [id, , cpu, usage, memPerc, net] = line.split("@@");
    if (!id || net === undefined) continue;
    const [used] = usage.split("/");
    const [rx, tx] = net.split("/");
    stats.set(id.trim(), {
      cpu: percentOf(cpu),
      memoryBytes: sizeOf(used),
      memoryPercent: percentOf(memPerc),
      rxBytes: sizeOf(rx),
      txBytes: sizeOf(tx),
    });
  }
  return list.map((c) => {
    // Podman's stats may give a shorter ID than ps.
    const s = stats.get(c.id) ?? [...stats].find(([id]) => c.id.startsWith(id) || id.startsWith(c.id))?.[1];
    if (!s) return c;
    const defined = Object.fromEntries(Object.entries(s).filter(([, v]) => v !== undefined));
    return { ...c, ...defined };
  });
}

/** Why the engine did not answer, in a few words. */
function failure(engine: Engine, text: string, exit: number): string {
  const name = ENGINE_NAME[engine];
  if (exit === 143 || exit === 137) return `${name} did not answer`;
  if (/permission denied/i.test(text)) return `No permission for ${name}`;
  if (/cannot connect|is the docker daemon running|connection refused|no such file or directory/i.test(text))
    return `${name} is not running`;
  return `${name} could not be read`;
}

export function parseContainers(stdout: string): Reading<Containers> {
  const out = splitExtra(stdout, "containers");
  if (!out?.complete) return missing("Could not be read");
  let first: string | undefined;
  for (const engine of ENGINES) {
    const ps = out.sections.get(`ps-${engine}`);
    if (ps === undefined) continue;
    const m = /\n?@@exit (\d+)\s*$/.exec(ps);
    const exit = m ? Number(m[1]) : 1;
    const body = m ? ps.slice(0, m.index) : ps;
    if (exit !== 0) {
      first ??= failure(engine, body, exit);
      continue;
    }
    const list = addStats(psRows(body), out.sections.get(`stats-${engine}`) ?? "");
    return ok({ engine, list });
  }
  return missing(first ?? NO_ENGINE);
}

export type ContainerCounts = { running: number; failed: number; stopped: number };
export function containerCounts(c: Containers): ContainerCounts {
  const n = { running: 0, failed: 0, stopped: 0 };
  for (const x of c.list) {
    if (x.state === "running" || x.state === "restarting" || x.state === "paused") n.running++;
    else if (x.exitCode !== undefined || x.state === "dead") n.failed++;
    else n.stopped++;
  }
  return n;
}
