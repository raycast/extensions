import { resolveChange } from "./changes";
import type { Report } from "./status";

export const commands = {
  "connection-status": "Connection Status",
  "quick-connect": "Quick Connect",
  disconnect: "Disconnect",
  "toggle-vpn": "Toggle VPN",
  reconnect: "Reconnect",
  favorites: "Favorites",
  "connect-to-favorite": "Connect to Favorite",
  "search-servers": "Search Servers",
  "secure-core": "Secure Core",
  "manage-netshield": "Manage NetShield",
} as const;

export type SetupTarget = keyof typeof commands;
export type SetupHint = "signin" | "expired" | "keychain" | "permissions";

export function needsSetup(report: Report) {
  return !!report.step && report.step !== "privacy";
}

export type CheckId = "homebrew" | "tools" | "cli" | "helper" | "signin" | "reports";
type Check = { id: CheckId; state: "done" | "todo" | "later" | "unknown" };

// Which check each guide belongs to.
export const stepCheck: Record<NonNullable<Report["step"]>, CheckId> = {
  brew: "homebrew",
  tools: "tools",
  install: "cli",
  conflict: "cli",
  unsupported: "cli",
  setup: "helper",
  repair: "helper",
  mismatch: "helper",
  review: "helper",
  account: "signin",
  privacy: "reports",
};

// Only claim what the last check established. Local files can’t confirm sign-in.
export function setupChecks({ status, step }: Report): Check[] {
  if (status) {
    const installed = status.helper === "present";
    const used = !!status.state;
    return [
      { id: "cli", state: "done" },
      { id: "helper", state: installed ? "done" : "todo" },
      { id: "signin", state: used ? "unknown" : installed ? "todo" : "later" },
      { id: "reports", state: status.reports === false ? "done" : used ? "todo" : "later" },
    ];
  }
  const order: CheckId[] = ["homebrew", "tools", "cli", "helper", "signin", "reports"];
  const at = step === "brew" ? 0 : step === "tools" ? 1 : step === "install" ? 2 : -1;
  if (at < 0) return [];
  return order.map((id, i) => ({ id, state: i < at ? "done" : i === at ? "todo" : "later" }));
}

// Launch context may originate outside the extension. Only offer known commands,
// never a supplied URL, shell command, server or saved change.
function returnTarget(requested: unknown, report: Report): SetupTarget {
  if (typeof requested !== "string" || !Object.hasOwn(commands, requested)) return "connection-status";
  const status = report.status;
  if (requested === "quick-connect" && status?.state !== "Disconnected") return "connection-status";
  if (requested === "disconnect" && status?.state !== "Connected") return "connection-status";
  if (requested === "reconnect" && (status?.state !== "Connected" || !resolveChange({ kind: "reconnect" }, status)))
    return "connection-status";
  return requested as SetupTarget;
}

export function setupPage(report: Report, requested?: unknown, hint?: unknown) {
  const { status, pending, step, error, officialApp } = report;
  if (pending) {
    if (!status || !report.executable || error) {
      return {
        title: "Change Pending, CLI Unavailable",
        message:
          "Raycast found a change lock but couldn’t read the CLI. Wait for any VPN operation to finish, then check or reinstall the Homebrew CLI before reviewing the lock.\n\nUse **Locate Change Lock** only after confirming no VPN process is active.",
        target: "connection-status" as const,
      };
    }
    return {
      title: "VPN Change Pending",
      message:
        "Wait for the CLI to finish, then press **⌘R**. If the warning remains, open **Connection Status** and choose **Review Interrupted Change**.",
      target: "connection-status" as const,
    };
  }
  if (error) return { title: "Couldn’t Check the CLI", message: error };
  if (!status && step) return { guide: step };
  if (!status || !report.executable)
    return {
      title: "CLI Unavailable",
      message: "**Raycast couldn’t read the CLI.** Check the Homebrew installation, then press **⌘R**.",
    };
  if (
    status.state === "Connecting" ||
    status.state === "Dropped" ||
    (status.state === "Connected" && needsSetup(report))
  )
    return {
      title: "Check the Current Tunnel",
      message:
        status.state === "Connecting"
          ? "**The CLI is connecting.** Wait for it to finish, then check **Connection Status** before continuing setup."
          : status.state === "Dropped"
            ? "**The VPN connection dropped.** In **Connection Status**, choose **Disconnect** to clear the tunnel."
            : "**The CLI reports an active tunnel.** Review it in **Connection Status** and disconnect before continuing setup.",
      target: "connection-status" as const,
    };
  if (officialApp !== false)
    return {
      title: officialApp ? "Quit the Official App" : "Official App Not Checked",
      message: officialApp
        ? "The official app manages a separate VPN connection. Quit it, then press **⌘R**."
        : "**Couldn’t check whether the official app is running.** Make sure it’s closed, then press **⌘R**.",
    };
  if (step && step !== "privacy" && step !== "account") return { guide: step };
  if (hint === "keychain")
    return {
      title: "Check the Login Keychain",
      message:
        "Your login Keychain may be locked. Unlock it on this Mac, then press **⌘R**. Raycast never asks for your password.",
    };
  if (hint === "permissions")
    return {
      title: "Check CLI Permissions",
      message:
        "macOS may have blocked the CLI. Review the CLI helper and Raycast’s permission to run the client, then press **⌘R**. Local checks can’t confirm authorization.",
    };
  if (hint === "expired") return { guide: "account" as const, hint: "expired" as const };
  if (hint === "signin") return { guide: "account" as const, hint: "signin" as const };
  if (!status.state) return { guide: "account" as const };
  const target = returnTarget(requested, report);
  return {
    title: "Local Checks Passed",
    ready: true,
    target,
    message:
      "The CLI and helper are installed. Raycast can’t verify sign-in or administrator permissions." +
      (status.reports !== false
        ? "\n\nThe CLI sends crash reports to its maintainer by default. Review **Crash Reporting** to change this."
        : "\n\nCLI crash reporting is off."),
  };
}

// A screen can outlive the active Homebrew link or a VPN state change.
export function canCopyCommand(displayed: Report, fresh: Report, arch: NodeJS.Architecture = process.arch) {
  if (
    !displayed.executable ||
    displayed.executable !== fresh.executable ||
    displayed.pending ||
    fresh.pending ||
    fresh.error
  )
    return false;
  if (displayed.step === "account") return !!fresh.status && fresh.status.helper === "present";
  if (displayed.step === "privacy") return !!fresh.status && fresh.status.reports !== false;
  if (displayed.step !== fresh.step) return false;
  if (displayed.step === "install") return arch === "arm64";
  return (
    (displayed.step === "setup" || displayed.step === "repair") &&
    !!fresh.status &&
    (!fresh.status.state || fresh.status.state === "Disconnected") &&
    fresh.officialApp === false
  );
}
