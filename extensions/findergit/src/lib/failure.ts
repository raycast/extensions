import { clean } from "./text";

/** The first FinderGit with the `findergit` command. An older one, run with a word, would open a second copy. */
export const MIN_VERSION = "0.84";
export const DOWNLOAD_URL = "https://findergit.app/download";

/** Why there is no answer. Each has its own words (`explain`) and its own way out (`wayOut`). */
export type FailureKind =
  | "missing"
  | "outdated"
  /** It has never written its repositories: it was never open with a root folder. */
  | "neverWritten"
  | "noAnswer"
  | "nothingThere"
  | "couldNotOpen"
  | "notUnderstood"
  | "newerFormat"
  | "unreadable";

export class FinderGitFailure extends Error {
  constructor(
    readonly kind: FailureKind,
    /** What FinderGit, or macOS, said of it, when there is something to add. */
    readonly detail = "",
  ) {
    super(detail || kind);
    this.name = "FinderGitFailure";
  }
}

export const asFailure = (error: unknown) =>
  error instanceof FinderGitFailure
    ? error
    : new FinderGitFailure("unreadable", clean(error instanceof Error ? error.message : String(error)));

/** What gets out of a failure first, wherever it is told. */
export const wayOut = ({ kind }: FinderGitFailure): "download" | "open" | "retry" =>
  kind === "missing" || kind === "outdated" ? "download" : kind === "neverWritten" ? "open" : "retry";

/** What the command was run for: status 69 is a different refusal for each. */
export type Purpose = "read" | "open";

/** The command's exit statuses (`LauncherCommand.Exit`). */
export function failureOf(status: number | null, stderr: string, purpose: Purpose): FinderGitFailure {
  const said = clean(
    stderr
      .trim()
      .split("\n")[0]
      .replace(/^findergit: /, ""),
  );
  const reason = said.charAt(0).toUpperCase() + said.slice(1);
  switch (status) {
    case 64:
      return new FinderGitFailure("notUnderstood", reason);
    case 66:
      return new FinderGitFailure("nothingThere", reason);
    case 69:
      return purpose === "read" ? new FinderGitFailure("neverWritten") : new FinderGitFailure("couldNotOpen", reason);
    default:
      return new FinderGitFailure("unreadable", reason || `FinderGit's command ended with status ${status ?? "none"}.`);
  }
}

export type Explanation = {
  title: string;
  /** What happened, and what to do about it, in a sentence or two. */
  text: string;
};

/** The words for a failure, the same in a view, in the menu bar and for Raycast AI. */
export function explain({ kind, detail }: FinderGitFailure): Explanation {
  switch (kind) {
    case "missing":
      return {
        title: "FinderGit Is Not Installed",
        text: `This extension shows the repositories the FinderGit app follows. Download it: ${DOWNLOAD_URL}`,
      };
    case "outdated":
      return {
        title: "FinderGit Needs an Update",
        text: `${detail ? `This Mac has FinderGit ${detail}. ` : ""}This extension needs FinderGit ${MIN_VERSION} or later: ${DOWNLOAD_URL}`,
      };
    case "neverWritten":
      return {
        title: "FinderGit Has No List Yet",
        text: "Open FinderGit once, with a root folder that holds your repositories. The list appears here by itself.",
      };
    case "noAnswer":
      return { title: "FinderGit Did Not Answer", text: "It took too long. Try again in a few seconds." };
    case "nothingThere":
      return { title: "Nothing to Open There", text: detail || "There is no file or folder at that path." };
    case "couldNotOpen":
      return { title: "Could Not Open FinderGit", text: detail || "Try again, or open FinderGit by hand." };
    case "notUnderstood":
      return {
        title: "FinderGit Did Not Understand",
        text: `${detail} Update FinderGit and this extension: one of them is older than the other.`.trim(),
      };
    case "newerFormat":
      return {
        title: "This Extension Needs an Update",
        text: `${detail} Raycast updates its extensions by itself; you can also check for updates in the Store.`.trim(),
      };
    case "unreadable":
      return {
        title: "Could Not Read FinderGit's Answer",
        text: detail || "Try again. If it goes on, update FinderGit.",
      };
  }
}
