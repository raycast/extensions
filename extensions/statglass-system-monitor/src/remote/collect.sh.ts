// The one script sent to a remote machine. It finds out the system by itself, so nothing about it has to be remembered,
// and uses the Statglass helper on a Mac where the user installed it. Pure.
import { HELPER_FILE, HELPER_FOLDER } from "./helper.sh";
import { linuxScript } from "./linux.sh";
import { macosScript } from "./macos.sh";

export type RemoteHelper = "none" | "outdated" | "current";
/** What the first line says: which system this is, and whether the helper is there. */
export type Hello = { system: string; helper: RemoteHelper };

/** Seconds between frames, and frames per connection. Every connection lasts about half a minute (docs/PLAN.md). */
export type Pace = { intervalSec: number; ticks: number };
export const HELPER_PACE: Pace = { intervalSec: 1, ticks: 30 };
export const SCRIPT_PACE: Pace = { intervalSec: 2, ticks: 15 };

export type CollectOptions = {
  /** For the Processes screen. */
  allProcesses: boolean;
  /** Slower readings for lists of machines. Left out, each kind of machine is read at its usual pace. */
  pace?: Pace;
};

export function collectScript({ allProcesses, pace }: CollectOptions): string {
  const helper = pace ?? HELPER_PACE;
  const script = { ...(pace ?? SCRIPT_PACE), allProcesses };
  // The shell reads each branch whole before running it, so the rest of the script is never taken for a command's input.
  return `system=$(uname -s 2>/dev/null)
case "$system" in
Darwin)
  folder="$HOME/${HELPER_FOLDER}"
  state=none
  if [ -x "$folder/${HELPER_FILE}" ]; then state=current
  elif ls "$folder"/StatglassHelper-* >/dev/null 2>&1; then state=outdated
  fi
  printf '@@system Darwin %s\\n' "$state"
  if [ "$state" = current ]; then
    "$folder/${HELPER_FILE}" streamSamples ${helper.intervalSec * 1000} ${helper.ticks} ${allProcesses ? 2000 : 40} </dev/null && exit 0
    # It could not run here, so go on with the built-in commands.
    printf '@@system Darwin none\\n' || exit 0
  fi
${macosScript(script)}
  ;;
Linux)
  printf '@@system Linux none\\n'
${linuxScript(script)}
  ;;
*)
  printf '@@system %s none\\n' "\${system:-unknown}"
  ;;
esac
`;
}

export function parseHello(line: string): Hello | undefined {
  const m = /^@@system (\S+) (none|outdated|current)\r?$/.exec(line);
  return m ? { system: m[1], helper: m[2] as RemoteHelper } : undefined;
}
