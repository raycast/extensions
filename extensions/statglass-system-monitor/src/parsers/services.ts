// The services a machine runs, from launchd or systemd, with the ones that failed first. Watch only. Pure.
import { type Reading, missing, ok } from "../core/snapshot";
import { splitExtra } from "../remote/extras.sh";

export type ServiceState = "running" | "failed" | "stopped";

export type Service = {
  name: string;
  state: ServiceState;
  pid?: number;
  /** Why it failed, or what systemd says it is doing. */
  detail?: string;
};

export type Services = { manager: "launchd" | "systemd"; list: Service[] };

export const NO_SYSTEMD = "Needs systemd";

/** Signals that mean the program crashed, rather than being stopped on purpose. launchd stops idle jobs with SIGKILL. */
const CRASH: Record<number, string> = {
  4: "SIGILL",
  5: "SIGTRAP",
  6: "SIGABRT",
  7: "SIGEMT",
  8: "SIGFPE",
  10: "SIGBUS",
  11: "SIGSEGV",
  12: "SIGSYS",
};

/** `launchctl list`: PID or "-", the last exit status (a negative one is a signal), and the label. */
function launchdRows(text: string): Service[] {
  return text.split("\n").flatMap((line): Service[] => {
    const m = /^(-|\d+)\t(-?\d+)\t(.+)$/.exec(line);
    if (!m) return [];
    const pid = m[1] === "-" ? undefined : Number(m[1]);
    const status = Number(m[2]);
    const name = m[3].trim();
    if (pid !== undefined) return [{ name, state: "running", pid }];
    if (status > 0) return [{ name, state: "failed", detail: `Exit code ${status}` }];
    if (CRASH[-status]) return [{ name, state: "failed", detail: `Crashed, ${CRASH[-status]}` }];
    return [{ name, state: "stopped" }];
  });
}

/** `systemctl list-units --plain --no-legend`: unit, load, active, sub, then the description. */
function systemdRows(text: string): Service[] {
  return text.split("\n").flatMap((line): Service[] => {
    const m = /^\s*(\S+?)(?:\.service)?\s+(\S+)\s+(\S+)\s+(\S+)\s*(.*)$/.exec(line);
    // A unit that is only mentioned somewhere, without a file, is no service of this machine.
    if (!m || m[2] === "not-found") return [];
    const [, name, , active, sub, description] = m;
    const state: ServiceState =
      active === "failed"
        ? "failed"
        : active === "active" || active === "activating" || active === "reloading"
          ? sub === "exited"
            ? "stopped"
            : "running"
          : "stopped";
    return [{ name, state, detail: state === "failed" ? description || "Failed" : sub }];
  });
}

export function parseServices(stdout: string): Reading<Services> {
  const out = splitExtra(stdout, "services");
  if (!out?.complete) return missing("Could not be read");
  if (out.system === "Darwin")
    return ok({ manager: "launchd", list: launchdRows(out.sections.get("launchctl") ?? "") });
  const systemd = out.sections.get("systemd");
  if (systemd === undefined) return missing(NO_SYSTEMD);
  return ok({ manager: "systemd", list: systemdRows(systemd) });
}

export function serviceCounts(s: Services): Record<ServiceState, number> {
  const n = { running: 0, failed: 0, stopped: 0 };
  for (const x of s.list) n[x.state]++;
  return n;
}
