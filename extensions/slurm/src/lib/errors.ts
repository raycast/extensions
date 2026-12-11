import { showFailureToast } from "@raycast/utils";

export type SshErrorKind =
  | "auth"
  | "host-key"
  | "unknown-host"
  | "host-not-in-config"
  | "refused"
  | "timeout"
  | "network"
  | "remote-cmd"
  | "slurm-missing"
  | "unknown";

export type SshErrorInfo = {
  kind: SshErrorKind;
  host?: string;
  title: string;
  message: string;
  hint?: string;
  raw: string;
};

export class SshError extends Error {
  constructor(public readonly info: SshErrorInfo) {
    super(info.message);
    this.name = "SshError";
  }
}

// Kept as a subclass so legacy `err instanceof SshAuthError` checks
// (select-cluster.tsx, multi.ts) keep matching auth failures.
export class SshAuthError extends SshError {
  public readonly host: string;
  constructor(info: SshErrorInfo) {
    super(info);
    this.name = "SshAuthError";
    this.host = info.host ?? "";
  }
}

type RawError = { stderr?: string; message?: string; code?: number | string; signal?: string };

function extractText(err: unknown): { stderr: string; message: string } {
  if (err && typeof err === "object") {
    const e = err as RawError;
    return { stderr: (e.stderr ?? "").trim(), message: (e.message ?? "").trim() };
  }
  return { stderr: "", message: String(err) };
}

// Lines that stock SSH / remote login shells emit to stderr but that never
// indicate a real failure. The macOS GUI locale (forwarded via SendEnv) is the
// worst offender: without stripping it, a genuinely-failed remote command
// (e.g. `scontrol show job` for a finished job) reported the locale warning as
// its message instead of the real "Invalid job id specified". We normalize the
// locale in ssh.ts so this shouldn't fire, but keep the filter for clusters or
// SSH configs that inject it some other way.
const BENIGN_STDERR = [
  /warning:\s*setlocale/i,
  /cannot change locale/i,
  /^\s*Warning: Permanently added .* to the list of known hosts\.?\s*$/i,
  /^\s*Pseudo-terminal will not be allocated/i,
];

function stripBenign(stderr: string): string {
  return stderr
    .split("\n")
    .filter((line) => line.trim() && !BENIGN_STDERR.some((re) => re.test(line)))
    .join("\n")
    .trim();
}

function firstLine(s: string, max = 200): string {
  const line =
    s
      .split("\n")
      .find((l) => l.trim().length > 0)
      ?.trim() ?? "";
  return line.length > max ? `${line.slice(0, max - 1)}…` : line;
}

function withHost(s: string, host?: string): string {
  return host ? `${s} — ${host}` : s;
}

export function classifySshError(err: unknown, host?: string): SshErrorInfo {
  if (err instanceof SshError) {
    // If a caller passes an already-classified error, just rehome the host.
    return { ...err.info, host: err.info.host ?? host };
  }
  const { stderr: rawStderr, message } = extractText(err);
  const stderr = stripBenign(rawStderr);
  const raw = rawStderr || message || "Unknown error";
  const haystack = `${stderr}\n${message}`;

  // Auth
  // OpenSSH says "Permission denied (publickey,…)" / "Permission denied, please try
  // again." — not Slurm's "Access/permission denied", which is a site policy.
  if (
    /Permission denied( \(|, please)|publickey|password:|verification code|Two-factor|Could not request channel/i.test(
      haystack,
    )
  ) {
    return {
      kind: "auth",
      host,
      title: withHost("Authentication required", host),
      message: "SSH refused the non-interactive login (key, password, or 2FA needed).",
      hint: "Open in Terminal to authenticate, then come back.",
      raw,
    };
  }

  // Host key
  if (/Host key verification failed|REMOTE HOST IDENTIFICATION HAS CHANGED/i.test(haystack)) {
    return {
      kind: "host-key",
      host,
      title: withHost("Host key changed", host),
      message: "The server's identity doesn't match ~/.ssh/known_hosts.",
      hint: host
        ? `If you trust the new key, run: ssh-keygen -R ${host}`
        : "If you trust the new key, run: ssh-keygen -R <host>",
      raw,
    };
  }

  // DNS
  if (
    /Could not resolve hostname|nodename nor servname|Name or service not known|Temporary failure in name resolution/i.test(
      haystack,
    )
  ) {
    return {
      kind: "unknown-host",
      host,
      title: withHost("Unknown host", host),
      message: "DNS could not resolve the hostname.",
      hint: "Check HostName in ~/.ssh/config, your network, or your VPN.",
      raw,
    };
  }

  // Refused
  if (/Connection refused/i.test(haystack)) {
    return {
      kind: "refused",
      host,
      title: withHost("Connection refused", host),
      message: "The host responded but isn't accepting SSH connections.",
      hint: "Check that sshd is running on the host and the Port is correct.",
      raw,
    };
  }

  // Timeout (covers ETIMEDOUT, ConnectTimeout exit, and command-timeout signals)
  if (
    /Connection timed out|Operation timed out|ETIMEDOUT/i.test(haystack) ||
    (err && typeof err === "object" && (err as RawError).code === "ETIMEDOUT") ||
    (err && typeof err === "object" && (err as RawError).signal === "SIGTERM")
  ) {
    return {
      kind: "timeout",
      host,
      title: withHost("Connection timed out", host),
      message: "No response within the SSH connect window.",
      hint: "Check your VPN, your network, or that the host is online.",
      raw,
    };
  }

  // Network
  if (/Network is unreachable|No route to host/i.test(haystack)) {
    return {
      kind: "network",
      host,
      title: withHost("Network unreachable", host),
      message: "Your machine has no route to the host.",
      hint: "Check your network connection or VPN.",
      raw,
    };
  }

  // Remote command failure (squeue/scancel/scontrol etc. wrote something useful to stderr).
  if (stderr) {
    return {
      kind: "remote-cmd",
      host,
      title: host ? `${host}: command failed` : "Remote command failed",
      message: firstLine(stderr),
      hint: remoteHint(stderr),
      raw,
    };
  }

  return {
    kind: "unknown",
    host,
    title: withHost("SSH error", host),
    message: firstLine(message || raw),
    raw,
  };
}

// Plain-language reasons for Slurm refusals that otherwise read as cryptic RPC errors.
export function remoteHint(stderr: string): string | undefined {
  if (/Access\/permission denied|Access denied|Permission denied/i.test(stderr)) {
    return "This cluster hides this information from regular users (Slurm PrivateData).";
  }
  if (/Unable to contact slurm controller|Socket timed out on send\/recv|Zero Bytes were transmitted/i.test(stderr)) {
    return "The Slurm controller didn't answer — it may be down or overloaded. Retry in a moment.";
  }
  if (/Invalid user for SlurmUser|Invalid account|User not found/i.test(stderr)) {
    return "Slurm doesn't know your user on this cluster (no association).";
  }
  return undefined;
}

export function toSshError(err: unknown, host?: string): SshError {
  if (err instanceof SshError) return err;
  const info = classifySshError(err, host);
  return info.kind === "auth" ? new SshAuthError(info) : new SshError(info);
}

export function makeHostNotInConfigError(host: string): SshError {
  return new SshError({
    kind: "host-not-in-config",
    host,
    title: `Host '${host}' is not in ~/.ssh/config`,
    message: "There's no matching Host entry for this alias.",
    hint: 'Add a Host entry to ~/.ssh/config or pick another host in "Select Clusters".',
    raw: `resolveHost('${host}') returned null`,
  });
}

export function makeSlurmNotFoundError(host: string): SshError {
  return new SshError({
    kind: "slurm-missing",
    host,
    title: withHost("Slurm commands not found", host),
    message:
      "squeue isn't on this host's PATH — not by default, not in /opt/slurm or /usr/local, and not after a login shell with `module load slurm`.",
    hint: "Load Slurm in ~/.bashrc (above any early return), or point the alias at a login node.",
    raw: "squeue: command not found",
  });
}

export async function showSshErrorToast(err: unknown, host?: string, context?: string): Promise<void> {
  const info = classifySshError(err, host);
  const title = context ? `${context}: ${info.title}` : info.title;
  await showFailureToast(info.hint ?? info.message, { title });
}
