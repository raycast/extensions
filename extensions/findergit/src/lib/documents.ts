import { basename } from "path";
import { FinderGitFailure } from "./failure";

/**
 * The document `findergit repos --json` prints. A field that is `null` is NOT KNOWN: it is never
 * shown, counted or told to Raycast AI as zero, clean or passing. A key this version does not know
 * is left alone, as FinderGit's documentation asks.
 */

/** FinderGit raises it only when a field is removed, renamed or changes meaning. */
export const SUPPORTED_SCHEMA = 1;

export type Checks = "failing" | "pending" | "passing";

export type Repository = {
  path: string;
  name: string;
  /** A linked worktree, beside its main checkout. */
  worktree: boolean;
  /** Null when `detached`, and while FinderGit has not read the status. */
  branch: string | null;
  detached: boolean | null;
  /** `origin/main`; null when the branch follows nothing. */
  upstream: string | null;
  /** Commits to push and to pull, as of the last fetch; null with no upstream to count against. */
  ahead: number | null;
  behind: number | null;
  /** Changed files, new ones included. Null until FinderGit has read the status. */
  changes: number | null;
  staged: number | null;
  conflicts: number | null;
  /** On the remote's default branch, `checksBranch`, not on what is checked out. */
  checks: Checks | null;
  checksBranch: string | null;
  checksReadAt: number | null;
};

export type Repositories = {
  /** The version of the FinderGit that wrote it. */
  app: string;
  /** When it was written, in Unix seconds as every time here. While `live`, that is the last change. */
  asOf: number;
  /** Whether a window of FinderGit is open and follows them. When not, they are as they stood at `asOf`. */
  live: boolean;
  repositories: Repository[];
};

type Fields = Record<string, unknown>;

const text = (value: unknown) => (typeof value === "string" && value !== "" ? value : null);
const figure = (value: unknown) =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : null;
/** The last second a `Date` can hold: past it, drawing the time throws. */
const LAST_SECOND = 8_640_000_000_000;
const time = (value: unknown) => {
  const seconds = figure(value);
  return seconds !== null && seconds <= LAST_SECOND ? seconds : null;
};
const flag = (value: unknown) => (typeof value === "boolean" ? value : null);
const checks = (value: unknown): Checks | null =>
  value === "failing" || value === "pending" || value === "passing" ? value : null;

const isFields = (value: unknown): value is Fields =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function repository(value: unknown): Repository {
  const fields = isFields(value) ? value : {};
  const path = text(fields.path);
  // without its path there is nothing to open, and leaving it out would hide it
  if (!path?.startsWith("/")) throw new FinderGitFailure("unreadable", "A repository in it has no path.");
  return {
    path,
    name: text(fields.name) ?? (basename(path) || path),
    worktree: fields.worktree === true,
    branch: text(fields.branch),
    detached: flag(fields.detached),
    upstream: text(fields.upstream),
    ahead: figure(fields.ahead),
    behind: figure(fields.behind),
    changes: figure(fields.changes),
    staged: figure(fields.staged),
    conflicts: figure(fields.conflicts),
    checks: checks(fields.checks),
    checksBranch: text(fields.checksBranch),
    checksReadAt: time(fields.checksReadAt),
  };
}

export function parseRepositories(printed: string): Repositories {
  let document: unknown;
  try {
    document = JSON.parse(printed);
  } catch {
    throw new FinderGitFailure("unreadable", "What it printed is not JSON.");
  }
  if (!isFields(document) || typeof document.schema !== "number") throw new FinderGitFailure("unreadable");
  if (document.schema !== SUPPORTED_SCHEMA) {
    throw new FinderGitFailure("newerFormat", `FinderGit answers in format ${document.schema}, which is new to it.`);
  }
  const asOf = time(document.asOf);
  if (asOf === null || !Array.isArray(document.repositories)) throw new FinderGitFailure("unreadable");
  return {
    app: text(document.app) ?? "?",
    asOf,
    live: document.live === true,
    repositories: document.repositories.map(repository),
  };
}
