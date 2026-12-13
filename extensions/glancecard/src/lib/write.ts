// Writing the setup on the viewer's GitHub, for whoever lets the extension: each file is a commit
// on the default branch of the profile repository, through the contents API, which refuses a file
// changed since it was read rather than overwriting it. Reading never comes here.
import {
  DEPENDABOT_PATH,
  decode,
  dependabotFile,
  watchesActions,
  withDependabotEntry,
  withProfileEmbed,
} from "./setup";

const API = "https://api.github.com";

export class WriteError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "WriteError";
  }
}

/** A write token that belongs to someone other than the repository's owner. */
export class WrongAccountError extends Error {
  constructor(
    readonly login: string,
    readonly owner: string,
    repo: string,
  ) {
    super(
      `Glancecard can write as ${login}, not as ${owner}: sign in to GitHub as ${owner} to let it commit to ${repo}`,
    );
    this.name = "WrongAccountError";
  }
}

async function call<T>(token: string, method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "glancecard-raycast",
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(30000),
  });
  if (!res.ok) {
    const text = await res.text();
    let message = text;
    try {
      message = (JSON.parse(text) as { message?: string }).message ?? text;
    } catch {
      // Not JSON: the body as it came.
    }
    throw new WriteError(res.status, `${message} (HTTP ${res.status})`);
  }
  return (res.status === 204 || res.status === 205 ? undefined : await res.json()) as T;
}

async function orNull<T>(request: Promise<T>): Promise<T | null> {
  try {
    return await request;
  } catch (error) {
    if (error instanceof WriteError && error.status === 404) return null;
    throw error;
  }
}

/** A write refused, said so the viewer knows what to change. */
export function explainWriteError(error: unknown, personal: boolean, repo: string): Error {
  if (error instanceof WrongAccountError && personal) {
    return new Error(`The Personal Access Token in the preferences is ${error.login}'s, not ${error.owner}'s`);
  }
  if (!(error instanceof WriteError)) return error instanceof Error ? error : new Error(String(error));
  if (error.status === 401) {
    return new Error(
      personal
        ? "GitHub refused the Personal Access Token in the preferences"
        : "GitHub refused the sign-in: try again to sign in anew",
    );
  }
  if (error.status === 403 || error.status === 404) {
    return new Error(
      personal
        ? `The Personal Access Token in the preferences cannot write to ${repo}. Give it read and write access to Contents, Workflows and Actions on ${repo} (fine-grained), or the public_repo and workflow scopes (classic). GitHub said: ${error.message}`
        : `GitHub did not let Glancecard write to ${repo}: ${error.message}`,
    );
  }
  if (error.status === 409)
    return new Error(`A file changed on GitHub since Glancecard read it: try again. ${error.message}`);
  return error;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const encodePath = (path: string) => path.split("/").map(encodeURIComponent).join("/");

interface RepoFile {
  path: string;
  sha: string;
  text: string;
}

/** A file from the contents API (`/contents/<path>` or `/readme`), or null when there is none. */
async function readContents(token: string, url: string): Promise<RepoFile | null> {
  const file = await orNull(call<{ path: string; sha: string; content: string }>(token, "GET", url));
  return file && { path: file.path, sha: file.sha, text: decode(file.content) };
}

/**
 * The README a profile shows: README.md at the root, and no other (GitHub's docs). `/readme` is asked only
 * for the same file in another case, since it prefers `.github/README.md` and takes any extension.
 */
async function profileReadme(token: string, repo: string, ref: string): Promise<RepoFile | null> {
  const exact = await readContents(token, `/repos/${repo}/contents/README.md${ref}`);
  if (exact) return exact;
  const preferred = await readContents(token, `/repos/${repo}/readme${ref}`);
  return preferred && /^readme\.md$/i.test(preferred.path) ? preferred : null;
}

/** What the viewer asked for, as it should end up on GitHub. */
export interface Intent {
  repo: string;
  /** The workflow at its path; `was`, the text the change was made from (null: no file), which must still be so. */
  workflow?: { path: string; text: string; was?: string | null };
  /** Make Dependabot watch GitHub Actions, so the workflow follows glancecard's releases. */
  dependabot?: boolean;
  /** The profile card's embed for the README, and the folders an older embed of it may point at besides glancecard's own. */
  readme?: { embed: string; outDirs: (string | undefined)[] };
}

/** One file to commit. */
export interface Write {
  path: string;
  text: string;
  /** The blob it replaces; absent for a new file. */
  sha?: string;
  message: string;
  /** What it does, for the confirmation and the summary. */
  what: string;
}

export interface Prepared {
  repo: string;
  /** Null when the repository does not exist yet: it is created first. */
  branch: string | null;
  writes: Write[];
  /** What is left to the viewer, said in a sentence each. */
  byHand: string[];
  /** The workflow file to run once the writes are in; null when the workflow does not change. */
  run: string | null;
}

/** The files an intent comes to, read fresh with the token that will write them. */
export async function prepare(token: string, intent: Intent): Promise<Prepared> {
  const { repo } = intent;
  const [me, home] = await Promise.all([
    call<{ login: string }>(token, "GET", "/user"),
    orNull(call<{ default_branch: string }>(token, "GET", `/repos/${repo}`)),
  ]);
  // The repository is the viewer's: a write sign-in made as someone else would write, or create, elsewhere.
  const owner = repo.split("/")[0];
  if (me.login.toLowerCase() !== owner.toLowerCase()) throw new WrongAccountError(me.login, owner, repo);
  const branch = home?.default_branch ?? null;
  // What the intent touches, read at once; nothing to read in a repository not created yet.
  const ref = branch ? `?ref=${encodeURIComponent(branch)}` : "";
  const read = (wanted: unknown, url: string) => (branch && wanted ? readContents(token, `${url}${ref}`) : null);
  const [workflow, dependabot, readme] = await Promise.all([
    read(intent.workflow, `/repos/${repo}/contents/${encodePath(intent.workflow?.path ?? "")}`),
    read(intent.dependabot, `/repos/${repo}/contents/${DEPENDABOT_PATH}`),
    branch && intent.readme ? profileReadme(token, repo, ref) : null,
  ]);
  const writes: Write[] = [];
  const byHand: string[] = [];
  let run: string | null = null;

  if (intent.workflow) {
    const { path, text, was } = intent.workflow;
    // Already as wanted counts as unchanged: a try that stopped halfway committed it.
    const now = workflow?.text ?? null;
    if (was !== undefined && now !== was && now !== text) {
      throw new Error(`${path} changed on GitHub since Glancecard read it: check again, then retry`);
    }
    if (workflow?.text !== text) {
      writes.push({
        path,
        text,
        sha: workflow?.sha,
        message: workflow ? "Change the glancecard workflow" : "Add the glancecard workflow",
        what: workflow ? `changes \`${path}\`` : `adds \`${path}\``,
      });
      run = path.split("/").pop() ?? null;
    }
  }

  if (intent.dependabot && !(dependabot && watchesActions(dependabot.text))) {
    const text = dependabot ? withDependabotEntry(dependabot.text) : dependabotFile();
    if (text) {
      writes.push({
        path: DEPENDABOT_PATH,
        text,
        sha: dependabot?.sha,
        message: "Let Dependabot keep GitHub Actions current",
        what: dependabot
          ? `adds the GitHub Actions entry to \`${DEPENDABOT_PATH}\``
          : `adds \`${DEPENDABOT_PATH}\`, so Dependabot moves the workflow to each new glancecard release`,
      });
    } else {
      byHand.push(
        `Add the GitHub Actions entry under \`updates:\` in \`${DEPENDABOT_PATH}\`: its list is not one Glancecard can extend.`,
      );
    }
  }

  if (intent.readme) {
    // A repository created now starts with the README GitHub writes: a title.
    const base = readme?.text ?? `# ${repo.split("/")[1]}\n`;
    const { text, how } = withProfileEmbed(base, intent.readme.embed, intent.readme.outDirs);
    if (how !== "kept") {
      const path = readme?.path ?? "README.md";
      writes.push({
        path,
        text,
        sha: readme?.sha,
        message:
          how === "replaced" ? "Update the glancecard card in the README" : "Add the glancecard card to the README",
        what:
          how === "replaced"
            ? `puts the new card in place of the old one in \`${path}\``
            : `adds the card at the end of \`${path}\``,
      });
    }
  }

  return { repo, branch, writes, byHand, run };
}

/** What applying came to: the files that went in, the one that did not, and the run. */
export interface Applied {
  landed: Write[];
  /** The write GitHub refused once others had gone in, with why. */
  failed?: { write: Write; error: unknown };
  started: Started | null;
  /** Why the run did not start, once the workflow was in. */
  runError?: string;
}

/** The repository, created when it is missing, then every write in order, then the workflow run once. */
export async function apply(token: string, prepared: Prepared, step: (what: string) => void): Promise<Applied> {
  const { repo } = prepared;
  let { branch, writes } = prepared;
  if (!branch) {
    step(`Creating ${repo}`);
    const created = await call<{ default_branch: string }>(token, "POST", "/user/repos", {
      name: repo.split("/")[1],
      auto_init: true,
    });
    branch = created.default_branch;
    // GitHub has written a README with the title the card was planned under: replace it, by its sha.
    const readme = await readContents(token, `/repos/${repo}/readme?ref=${encodeURIComponent(branch)}`);
    if (readme) writes = writes.map((w) => (w.path === readme.path && !w.sha ? { ...w, sha: readme.sha } : w));
  }
  const landed: Write[] = [];
  let failed: Applied["failed"];
  for (const w of writes) {
    step(`Committing ${w.path}`);
    try {
      await call(token, "PUT", `/repos/${repo}/contents/${encodePath(w.path)}`, {
        message: w.message,
        content: Buffer.from(w.text, "utf8").toString("base64"),
        branch,
        ...(w.sha ? { sha: w.sha } : {}),
      });
    } catch (error) {
      // Nothing in yet: a plain failure. Otherwise what went in is kept, and said, with the rest.
      if (!landed.length) throw error;
      failed = { write: w, error };
      break;
    }
    landed.push(w);
  }
  // The run starts once its workflow is in, whatever came after it.
  const run = prepared.run;
  if (!run || !landed.some((w) => w.path.split("/").pop() === run)) return { landed, failed, started: null };
  step("Starting the workflow");
  const file = encodeURIComponent(run);
  // A workflow committed a moment ago can take GitHub a few seconds to know.
  for (let attempt = 1; ; attempt++) {
    try {
      // GitHub names the run it starts, so the one followed is this one, not a run a minute older.
      const run = await call<{ workflow_run_id?: number; html_url?: string } | undefined>(
        token,
        "POST",
        `/repos/${repo}/actions/workflows/${file}/dispatches`,
        { ref: branch, return_run_details: true },
      );
      return {
        landed,
        failed,
        started: {
          id: run?.workflow_run_id ?? null,
          url: run?.html_url ?? `https://github.com/${repo}/actions/workflows/${file}`,
        },
      };
    } catch (error) {
      const unknown = error instanceof WriteError && (error.status === 404 || error.status === 422);
      // The files are in either way: a run that does not start is said, not thrown.
      if (!unknown || attempt >= 8) {
        return { landed, failed, started: null, runError: error instanceof Error ? error.message : String(error) };
      }
      await sleep(2500);
    }
  }
}

/** A run the extension started: its id when GitHub said it, and its page (the workflow's runs without one). */
export interface Started {
  id: number | null;
  url: string;
}

export interface Run {
  status: string;
  conclusion: string | null;
  url: string;
}

/** Where a run stands; null while GitHub does not show it yet, as for a moment after it is started. */
export async function runStatus(token: string, repo: string, id: number): Promise<Run | null> {
  const run = await orNull(
    call<{ status: string; conclusion: string | null; html_url: string }>(
      token,
      "GET",
      `/repos/${repo}/actions/runs/${id}`,
    ),
  );
  return run && { status: run.status, conclusion: run.conclusion, url: run.html_url };
}
