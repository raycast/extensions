import { heading, oneOf, orExplain, repositoryForAI } from "../lib/for-ai";
import { readRepositories } from "../lib/findergit";
import { FILTERS, isRead, isWaiting, matches, sorted } from "../lib/repos";

type Input = {
  /** Which repositories: "waiting" (the default: uncommitted changes, or commits to push or to pull), "changes" (uncommitted changes), "to-push", "to-pull", "no-remote-branch" (on a branch with no remote branch, or on no branch, where commits may never have been pushed), "failing-checks" or "all". */
  which?: string;
  /** Words to find in a repository's name, branch or path. Leave it out for every repository. */
  search?: string;
};

const WHICH = {
  waiting: isWaiting,
  changes: FILTERS.changes.keeps,
  "to-push": FILTERS.ahead.keeps,
  "to-pull": FILTERS.behind.keeps,
  "no-remote-branch": FILTERS.uncounted.keeps,
  "failing-checks": FILTERS.failing.keeps,
  all: () => true,
};

/** More than this would fill the conversation with one list. */
const MOST = 60;

/** The repositories FinderGit follows, those with something to finish first. Read-only: it runs no git. */
export default async function tool(input: Input) {
  const which = oneOf("which", input.which, Object.keys(WHICH) as (keyof typeof WHICH)[]);
  const reading = await orExplain(readRepositories());
  const { repositories, readAt } = reading;
  const { waiting, settled, unread } = sorted(
    repositories.filter((repository) => WHICH[which](repository) && matches(repository, input.search ?? "")),
  );
  const found = [...waiting, ...settled, ...unread];
  const total = (keeps: (repository: (typeof repositories)[number]) => boolean) => repositories.filter(keeps).length;
  return {
    ...heading(reading),
    totals: {
      repositories: repositories.length,
      withChanges: total(WHICH.changes),
      toPush: total(WHICH["to-push"]),
      toPull: total(WHICH["to-pull"]),
      failingChecks: total(WHICH["failing-checks"]),
      // these can hold commits that were never pushed, and nothing counts them
      onNoRemoteBranch: total(WHICH["no-remote-branch"]),
      notReadYet: total((repository) => !isRead(repository)),
    },
    matching: found.length,
    leftOut: found.length > MOST ? `${found.length - MOST} more match: search for less.` : null,
    repositories: found.slice(0, MOST).map((repository) => repositoryForAI(repository, readAt)),
  };
}
