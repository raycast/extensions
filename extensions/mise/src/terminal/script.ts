import type { MiseLocation } from "../mise/locate";
import { ERROR_FOOTER, SKILLS_FAILED, type MiseOperation } from "../mise/operations";

export type TerminalLaunch = { kind: "applescript"; source: string } | { kind: "open"; args: string[] };

export const GHOSTTY = "com.mitchellh.ghostty";
export const ITERM = "com.googlecode.iterm2";
export const TERMINAL = "com.apple.Terminal";

const BARE_WORD = /^[A-Za-z0-9_@%+=:,./-]+$/;

export function shellQuote(arg: string): string {
  return BARE_WORD.test(arg) ? arg : `'${arg.replace(/'/g, "'\\''")}'`;
}

export function commandLine(argv: string[]): string {
  return argv.map(shellQuote).join(" ");
}

export function miseCommandLine(
  location: Pick<MiseLocation, "path">,
  op: Pick<MiseOperation, "args" | "andThen">,
): string {
  return [op.args, ...(op.andThen ?? [])].map((args) => commandLine([location.path, ...args])).join(" && ");
}

// Stream stderr to the terminal while classifying it. Bash PIPESTATUS keeps mise's
// exit code separate from awk's verdict, including interrupts and mixed failures.
function upgradeWithInactive(location: MiseLocation, op: MiseOperation, inactive: string[]) {
  const classify = [
    "{ print; fflush() }",
    `/${ERROR_FOOTER.source}/ { next }`,
    "/^mise ERROR / { errors++ }",
    `/${SKILLS_FAILED.source}/ { skills++ }`,
    "END { exit !(errors == 1 && skills == 1) }",
  ].join(" ");
  const script = [
    "exec 3>&1",
    `NO_COLOR=1 ${commandLine([location.path, ...op.args])} 2>&1 >&3 | /usr/bin/awk ${shellQuote(classify)} >&2`,
    'codes=("${PIPESTATUS[@]}")',
    'if (( codes[0] != 0 && (codes[0] != 1 || codes[1] != 0) )); then exit "${codes[0]}"; fi',
    `${commandLine([location.path, ...inactive])} || exit $?`,
    'exit "${codes[0]}"',
  ].join("; ");
  return commandLine(["/bin/bash", "-c", script]);
}

// Terminal runs independently of Raycast, so a failed upgrade cannot show a toast.
export function upgradeInTerminal(location: MiseLocation, op: MiseOperation): string {
  const hint =
    "For a signer change, open Show Outdated Tools in Raycast, select the affected tool and press ⌘K → Review Upgrade Repair.";
  const command =
    op.partialFailure && op.andThen?.length === 1
      ? upgradeWithInactive(location, op, op.andThen[0])
      : miseCommandLine(location, op);
  return `${command} || (code=$?; echo ${shellQuote(hint)} >&2; exit "$code")`;
}

// An interactive login shell: -l alone skips .zshrc, where PATH additions, mise activate and
// exports such as CARGO_HOME usually live. A second one keeps the window open afterwards.
function keepOpen(command: string, shell: string): string {
  return `${command}; exec ${shellQuote(shell)} -l`;
}

export function shellCommandFor(command: string, shell: string): string {
  return `${shellQuote(shell)} -il -c ${shellQuote(keepOpen(command, shell))}`;
}

export function appleScriptString(value: string): string {
  return `"${value.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}

export function terminalLaunches(bundleId: string | undefined, command: string, shell: string): TerminalLaunch[] {
  const wrapped = shellCommandFor(command, shell);
  switch (bundleId) {
    case GHOSTTY:
      return [
        {
          kind: "applescript",
          source: [
            'tell application "Ghostty"',
            `  new window with configuration {command:${appleScriptString(wrapped)}}`,
            "  activate",
            "end tell",
          ].join("\n"),
        },
        { kind: "open", args: ["-na", "Ghostty.app", "--args", "-e", shell, "-il", "-c", keepOpen(command, shell)] },
      ];
    case ITERM:
      return [
        {
          kind: "applescript",
          source: [
            'tell application "iTerm"',
            `  create window with default profile command ${appleScriptString(wrapped)}`,
            "  activate",
            "end tell",
          ].join("\n"),
        },
      ];
    default:
      return [
        {
          kind: "applescript",
          source: [
            'tell application "Terminal"',
            `  do script ${appleScriptString(command)}`,
            "  activate",
            "end tell",
          ].join("\n"),
        },
      ];
  }
}
