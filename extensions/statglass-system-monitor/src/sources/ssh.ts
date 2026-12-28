// A remote machine over the system's own ssh: live readings, ending a process, and the opt-in helper on a Mac.
// Nothing is stored or left running there. Passwords and keys never pass through here: ssh uses the user's own setup.
import { type EndResult } from "../core/process-list";
import { FrameReader } from "../core/frames";
import type { Process, Sample, Snapshot } from "../core/snapshot";
import { type HelperFacts, parseHelper } from "../parsers/helper";
import { type LinuxFacts, parseLinux } from "../parsers/linux";
import { type MacosFacts, parseMacos } from "../parsers/macos";
import { HELPER_PACE, type Hello, type Pace, SCRIPT_PACE, collectScript, parseHello } from "../remote/collect.sh";
import { endScript, parseEnd } from "../remote/end.sh";
import { explainSshError, unsupported } from "../remote/errors";
import { type HelperResult, installScript, parseHelperResult, removeScript } from "../remote/helper.sh";
import { tailscaleCheckUrl } from "../remote/tailscale";
import { type Target, sshArgs } from "../remote/target";
import { runWithInput, streamLines } from "./lines";
import { type Connection, type Handlers, Live, type Status, type Trouble } from "./live";

const SSH = "/usr/bin/ssh";
const SHELL = ["/bin/sh", "-s"];

export type RemoteOptions = {
  target: Target;
  allProcesses: boolean;
  /** Slower readings, for a list of machines. */
  pace?: Pace;
  /** `lagMs` is how far charts have to run behind, so the next reading is known before it slides into view. */
  onSnapshot: (s: Snapshot, lagMs: number) => void;
  onStatus: (s: Status) => void;
  onHello?: (h: Hello) => void;
  /** Only for tests: what to run instead of ssh. */
  ssh?: string;
};

export function remoteSource(o: RemoteOptions): Live {
  const script = collectScript({ allProcesses: o.allProcesses, pace: o.pace });
  let helperFacts: HelperFacts | undefined;
  let linuxFacts: LinuxFacts | undefined;
  let macFacts: MacosFacts | undefined;
  let pace = o.pace ?? SCRIPT_PACE;

  const open = (on: Handlers): Connection => {
    const reader = new FrameReader();
    let hello: Hello | undefined;
    let asked = false;

    const parse = (line: string): Sample | undefined => {
      if (line.startsWith("{")) {
        const r = parseHelper(line, helperFacts);
        if (r) helperFacts = r.facts;
        return r?.sample;
      }
      const frame = reader.push(line);
      if (!frame) return undefined;
      if (hello?.system === "Linux") {
        const r = parseLinux(frame, linuxFacts);
        linuxFacts = r.facts;
        return r.sample;
      }
      const r = parseMacos(frame, macFacts);
      macFacts = r.facts;
      return r.sample;
    };

    const job = streamLines(o.ssh ?? SSH, sshArgs(o.target, SHELL), script, {
      line: (line) => {
        const h = parseHello(line);
        if (h) {
          hello = h;
          pace = o.pace ?? (h.helper === "current" ? HELPER_PACE : SCRIPT_PACE);
          connection.ticks = pace.ticks;
          o.onHello?.(h);
          return;
        }
        // Anything before the first line of our script comes from the machine's own login files.
        const sample = hello && parse(line);
        if (sample) on.sample(sample);
      },
      note: (stderr) => {
        const url = asked ? undefined : tailscaleCheckUrl(stderr);
        if (!url) return;
        asked = true;
        on.approval(url);
      },
      end: (code, stderr) => {
        const known = hello && (hello.system === "Darwin" || hello.system === "Linux");
        on.end(hello && !known ? unsupported(hello.system) : explainSshError(stderr, code));
      },
    });
    const connection: Connection = { stop: job.stop, ticks: pace.ticks };
    return connection;
  };

  return new Live({
    open,
    // ssh takes 15 s to notice a frozen link. Readings on a Mac without the helper can be 3 s apart.
    stallMs: (o.pace?.intervalSec ?? SCRIPT_PACE.intervalSec) * 1000 + 5000,
    startMs: 20_000,
    // Readings are up to a second late: the network, and the commands on a busy machine.
    onSnapshot: (s) => o.onSnapshot(s, pace.intervalSec * 1000 + 1200),
    onStatus: o.onStatus,
  });
}

/** One short job on the machine. Throws nothing: a connection problem comes back in words. */
async function once(target: Target, script: string, timeoutMs: number, ssh = SSH): Promise<string | Trouble> {
  const r = await runWithInput(ssh, sshArgs(target, SHELL), script, timeoutMs);
  if (r.stdout.includes("@@")) return r.stdout;
  if (r.timedOut && !r.stderr)
    return { title: "No answer", advice: "The machine did not answer in time.", kind: "timeout", retry: true };
  return explainSshError(r.stderr, r.code);
}

/** Runs one of the fixed scripts in `src/remote/extras.sh.ts`. Gives its output, or a connection problem in words. */
export function runRemoteScript(
  target: Target,
  script: string,
  timeoutMs: number,
  ssh?: string,
): Promise<string | Trouble> {
  return once(target, script, timeoutMs, ssh);
}

export async function endRemoteProcess(
  target: Target,
  p: Pick<Process, "pid" | "name">,
  force: boolean,
  ssh?: string,
): Promise<EndResult | Trouble> {
  const script = endScript(p, force);
  if (!script) return "refused";
  const out = await once(target, script, 15_000, ssh);
  return typeof out === "string" ? parseEnd(out) : out;
}

export async function installHelper(
  target: Target,
  helper: { base64: string; sha256: string },
  ssh?: string,
): Promise<HelperResult | Trouble> {
  const out = await once(target, installScript(helper.base64, helper.sha256), 90_000, ssh);
  return typeof out === "string" ? parseHelperResult(out) : out;
}

export async function removeHelper(target: Target, ssh?: string): Promise<HelperResult | Trouble> {
  const out = await once(target, removeScript(), 20_000, ssh);
  return typeof out === "string" ? parseHelperResult(out) : out;
}
