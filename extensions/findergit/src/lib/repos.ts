import { homedir } from "os";
import { dirname } from "path";
import { Repository } from "./documents";
import { clean, count } from "./text";

/** `~/Projects/site` for a path in the home folder. */
export const tilde = (path: string, home = homedir()) =>
  path === home ? "~" : path.startsWith(`${home}/`) ? `~${path.slice(home.length)}` : path;

/** Its name and its folder, to be shown: what is opened or copied is the name and the path as they are. */
export const nameOf = ({ name }: Repository) => clean(name, 100);
export const folderOf = ({ path }: Repository) => clean(tilde(path));

/** Whether FinderGit has read its status. Until then nothing is known of it, not even that it is clean. */
export const isRead = ({ changes }: Repository) => changes !== null;

const some = (figure: number | null) => figure !== null && figure > 0;

/**
 * Whether it holds something to finish: changes not committed, commits not pushed or not pulled.
 * The menu bar's number and the list's first section are both this.
 */
export const isWaiting = ({ changes, ahead, behind }: Repository) => some(changes) || some(ahead) || some(behind);

/**
 * Whether its branch has no remote branch to be counted against: it follows none, or one that is
 * gone. What was never pushed from there is in no figure, so it is said in words.
 */
export const isUncounted = (repository: Repository) => isRead(repository) && repository.ahead === null;

export const FILTERS = {
  all: { title: "All Repositories", keeps: () => true },
  changes: { title: "With Changes", keeps: ({ changes }: Repository) => some(changes) },
  ahead: { title: "To Push", keeps: ({ ahead }: Repository) => some(ahead) },
  behind: { title: "To Pull", keeps: ({ behind }: Repository) => some(behind) },
  uncounted: { title: "No Remote Branch", keeps: isUncounted },
  failing: { title: "Checks Failing", keeps: ({ checks }: Repository) => checks === "failing" },
} satisfies Record<string, { title: string; keeps: (repository: Repository) => boolean }>;
export type Filter = keyof typeof FILTERS;

/** `4 changes · 2 to push · 1 to pull`: what waits in it, and nothing of what is not known. */
export function whatWaits({ changes, conflicts, ahead, behind }: Repository): string {
  return [
    some(conflicts) && count(conflicts!, "conflict"),
    some(changes) && count(changes!, "change"),
    some(ahead) && `${ahead} to push`,
    some(behind) && `${behind} to pull`,
  ]
    .filter(Boolean)
    .join(" · ");
}

/** The branch to be shown, or what there is instead of one. */
export const branchOf = ({ branch, detached }: Repository) =>
  branch === null ? (detached ? "Detached HEAD" : "Not read yet") : clean(branch, 150);

/** One collator: a list this long is sorted at every key typed. */
const byName = new Intl.Collator(undefined, { numeric: true });
/** Those in conflict first, then by name. */
const inOrder = (a: Repository, b: Repository) =>
  Number(some(b.conflicts)) - Number(some(a.conflicts)) ||
  byName.compare(a.name, b.name) ||
  a.path.localeCompare(b.path);

/** The list's sections. A repository nobody has read yet is in neither of the first two. */
export function sorted(repositories: Repository[]) {
  const ordered = [...repositories].sort(inOrder);
  return {
    waiting: ordered.filter(isWaiting),
    settled: ordered.filter((repository) => isRead(repository) && !isWaiting(repository)),
    unread: ordered.filter((repository) => !isRead(repository) && !isWaiting(repository)),
  };
}

/** The folder each repository is in, for those whose name another one has too: two rows would read the same. */
export function foldersOfNamesakes(repositories: Repository[]): Map<string, string> {
  const times = new Map<string, number>();
  for (const { name } of repositories) times.set(name.toLowerCase(), (times.get(name.toLowerCase()) ?? 0) + 1);
  return new Map(
    repositories
      .filter(({ name }) => times.get(name.toLowerCase())! > 1)
      .map(({ path }) => [path, tilde(dirname(path))]),
  );
}

const plain = (text: string) =>
  text
    .normalize("NFKD")
    .replace(/\p{Mn}/gu, "")
    .toLowerCase();

/**
 * Whether every word of the search is somewhere in its name, its branch or its path. Raycast's own
 * filter matches the beginning of words, which finds no `api` in `acmeapi`. The path is the one shown,
 * from `~`, or the person's own name would match everything; the whole one is for a path pasted.
 */
export function matches({ name, branch, path }: Repository, search: string): boolean {
  const words = plain(search).split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const texts = [name, branch ?? "", tilde(path)].map(plain);
  return words.every(
    (word) => texts.some((text) => text.includes(word)) || (word.startsWith("/") && plain(path).includes(word)),
  );
}
