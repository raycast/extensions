import type { Problem } from "./documents";

export class CliError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly problems: Problem[] = [],
  ) {
    super(message);
    this.name = "CliError";
  }
}

const TITLES: Record<string, string> = {
  source_not_found: "The card is no longer connected",
  source_not_readable: "macOS did not allow reading the card",
  source_busy: "This card is already being ingested",
  no_destination: "Choose a destination first",
  not_ready: "The ingest cannot start yet",
  report_not_found: "That report no longer exists",
  job_not_found: "That ingest has already ended",
  invalid_layout: "The folder layout is not valid",
  invalid_config: "The FrameHarbor settings file is not valid",
  cancelled: "Cancelled before it finished",
  io: "Reading or writing a file failed",
  bad_output: "FrameHarbor returned something unexpected",
  not_runnable: "The FrameHarbor CLI could not be started",
};

const READ_PERMISSION_HINT = "Allow Raycast under System Settings > Privacy & Security > Files and Folders.";

export interface ErrorText {
  title: string;
  message: string;
}

export function describeError(error: unknown): ErrorText {
  if (!(error instanceof CliError)) {
    return { title: "Something went wrong", message: error instanceof Error ? error.message : String(error) };
  }
  const title = TITLES[error.code] ?? "FrameHarbor reported an error";
  if (error.code === "not_ready" && error.problems.length > 0) {
    return { title, message: error.problems.map((problem) => problem.message).join(" ") };
  }
  if (error.code === "source_not_readable") {
    return { title, message: `${error.message} ${READ_PERMISSION_HINT}` };
  }
  return { title, message: error.message };
}

export function isAbort(error: unknown): boolean {
  return error instanceof Error && error.name === "AbortError";
}
