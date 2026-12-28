import { clean } from "./text";

/** The first Netfox with the `netfox` command. An older one, run with a word, would open the app. */
export const MIN_VERSION = "0.64";
export const DOWNLOAD_URL = "https://netfox.app/download";
export const HELP_URL = "https://netfox.app/docs/ai-assistants";

/** Why there is no answer. Each has its own words and its own way out (`explain`). */
export type FailureKind =
  | "missing"
  | "outdated"
  | "notRunning"
  | "notAllowed"
  | "noAnswer"
  | "noDevice"
  | "severalDevices"
  /** Found here, not said by Netfox: what it says of a device is not what the list it was opened from says. */
  | "staleList"
  | "notUnderstood"
  | "newerFormat"
  | "unreadable";

export class NetfoxFailure extends Error {
  constructor(
    readonly kind: FailureKind,
    /** What Netfox, or macOS, said of it, when there is something to add. */
    readonly detail = "",
  ) {
    super(detail || kind);
    this.name = "NetfoxFailure";
  }
}

/** How a run of the command ended, as Node's `execFile` tells it. */
export type RunError = {
  /** The exit status, or a system error's code when the command never ran. */
  code?: number | string | null;
  stderr?: string;
  /** Stopped here, for taking too long. */
  killed?: boolean;
  message?: string;
};

/** The command's exit statuses (`AssistantExit`). */
const EXIT: Record<number, FailureKind> = {
  64: "notUnderstood",
  65: "severalDevices",
  66: "noDevice",
  77: "notAllowed",
};

export function failureOf(error: RunError): NetfoxFailure {
  const said = clean(
    (error.stderr ?? "")
      .trim()
      .split("\n")[0]
      .replace(/^netfox: /, ""),
    600,
  );
  const reason = said.charAt(0).toUpperCase() + said.slice(1);
  if (error.killed) return new NetfoxFailure("noAnswer", "Netfox took too long to answer.");
  if (typeof error.code !== "number") {
    return new NetfoxFailure("unreadable", clean(error.message ?? "The command could not be run."));
  }
  // 69 is also a Netfox that is open and still reading its history, or that a sandbox hides
  if (error.code === 69) return new NetfoxFailure(/\bnot running\b/i.test(reason) ? "notRunning" : "noAnswer", reason);
  const kind = EXIT[error.code];
  return new NetfoxFailure(kind ?? "unreadable", reason || `Netfox's command ended with status ${error.code}.`);
}

export type Explanation = {
  title: string;
  /** What happened, and what to do about it, in a sentence or two. */
  text: string;
};

/**
 * The words for a failure, the same in a view, in the menu bar and for Raycast AI. The switch is
 * named by the part of its title every version has: "Allow AI assistants".
 */
export function explain(failure: NetfoxFailure): Explanation {
  const { detail } = failure;
  switch (failure.kind) {
    case "missing":
      return {
        title: "Netfox Is Not Installed",
        text: `This extension shows what the free Netfox app knows about your network. Download it: ${DOWNLOAD_URL}`,
      };
    case "outdated":
      return {
        title: "Netfox Needs an Update",
        text: `${detail ? `This Mac has Netfox ${detail}. ` : ""}This extension needs Netfox ${MIN_VERSION} or later: ${DOWNLOAD_URL}`,
      };
    case "notRunning":
      return {
        title: "Netfox Is Not Running",
        text: "Netfox answers only while it is open. Open Netfox and try again.",
      };
    case "notAllowed":
      return {
        title: "Netfox Does Not Allow This Yet",
        text: "In Netfox, open Settings > Integrations and turn on Allow AI assistants. It is off until you say so.",
      };
    case "noAnswer":
      return { title: "Netfox Did Not Answer", text: detail || "Try again in a few seconds." };
    case "noDevice":
      return {
        title: "Netfox Does Not Know This Device",
        text: "No device Netfox knows is the one you asked for: it may have left the list since.",
      };
    case "severalDevices":
      return { title: "Several Devices Match", text: detail || "Ask again with one device's IP address." };
    case "staleList":
      return {
        title: "The List Is Out of Date",
        text: "Since it was read, this device was renamed or scanned again, or another took its address or name. Refresh the list, or look in Devices: it is there if Netfox still knows it.",
      };
    case "notUnderstood":
      return {
        title: "Netfox Did Not Understand",
        text: `${detail} Update Netfox and this extension: one of them is older than the other.`.trim(),
      };
    case "newerFormat":
      return {
        title: "This Extension Needs an Update",
        text: `${detail} Raycast updates its extensions by itself; you can also check for updates in the Store.`.trim(),
      };
    case "unreadable":
      return { title: "Could Not Read Netfox's Answer", text: detail || "Try again. If it goes on, update Netfox." };
  }
}

/** A failure that ends by itself, or by something the person does in Netfox: worth asking again. */
export const mayPass = (failure: NetfoxFailure) =>
  failure.kind === "notRunning" || failure.kind === "notAllowed" || failure.kind === "noAnswer";
