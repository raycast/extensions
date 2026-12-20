import { Toast, showToast } from "@raycast/api";

type KlackErrorKind = "not-installed" | "needs-update" | "unknown";

export class KlackError extends Error {
  constructor(
    public readonly kind: KlackErrorKind,
    message: string,
  ) {
    super(message);
    this.name = "KlackError";
  }
}

export function toCliError(err: unknown): KlackError {
  const { killed, stderr, message } = err as { killed?: boolean; stderr?: string; message?: string };

  if (killed) {
    return new KlackError("unknown", "Klack took too long to respond.");
  }

  const reason = stderr
    ?.trim()
    .split("\n")[0]
    .replace(/^Error: /, "");

  return new KlackError("unknown", reason || message || "Couldn't talk to Klack.");
}

const TITLES: Record<KlackErrorKind, string> = {
  "not-installed": "Klack is not installed",
  "needs-update": "Klack needs an update",
  unknown: "Couldn't reach Klack",
};

export async function reportError(err: unknown) {
  const klackErr =
    err instanceof KlackError ? err : new KlackError("unknown", err instanceof Error ? err.message : String(err));
  await showToast({ style: Toast.Style.Failure, title: TITLES[klackErr.kind], message: klackErr.message });
}
