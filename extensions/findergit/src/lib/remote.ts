import { readFile, stat } from "fs/promises";
import { join, resolve } from "path";
import { Repository } from "./documents";
import { clean } from "./text";

/**
 * The web page of a repository's remote. FinderGit's list does not hold it, so it is read here from
 * the repository's own configuration file: on the person's click only, for that repository only, and
 * as text. No git runs.
 */

/** Said to the person: why there is no page to open. */
export class NoWebPage extends Error {}

/** The file that holds a checkout's remotes: a linked worktree keeps it with the main one. */
async function configFile(repository: string): Promise<string> {
  const dotGit = join(repository, ".git");
  if ((await stat(dotGit)).isDirectory()) return join(dotGit, "config");
  const pointer = /^gitdir: (.+)$/m.exec(await readFile(dotGit, "utf8"));
  if (!pointer) throw new Error(`${dotGit} leads to no repository.`);
  const gitFolder = resolve(repository, pointer[1].trim());
  // a submodule has no `commondir`: its folder is its own
  const common = await readFile(join(gitFolder, "commondir"), "utf8").catch(() => ".");
  return join(resolve(gitFolder, common.trim()), "config");
}

/** A value as git reads it: quotes away, escapes undone, a comment left out. */
function valueOf(written: string): string {
  let value = "";
  let isQuoted = false;
  for (let index = 0; index < written.length; index++) {
    const character = written[index];
    if (character === "\\") value += written[++index] ?? "";
    else if (character === '"') isQuoted = !isQuoted;
    else if (!isQuoted && (character === "#" || character === ";")) break;
    else value += character;
  }
  return value.trim();
}

/** Each remote's address, the first one when it has several, by name. */
export function remotesIn(config: string): Map<string, string> {
  const remotes = new Map<string, string>();
  let remote: string | null = null;
  for (const line of config.split(/\r?\n/)) {
    const section = /^\s*\[\s*([^\s\]"]+)(?:\s+"((?:[^"\\]|\\.)*)")?\s*\]/.exec(line);
    if (section) {
      remote = section[1].toLowerCase() === "remote" ? (section[2]?.replace(/\\(.)/g, "$1") ?? null) : null;
      continue;
    }
    const entry = /^\s*url\s*=\s*(.*)$/i.exec(line);
    if (remote !== null && entry && !remotes.has(remote)) remotes.set(remote, valueOf(entry[1]));
  }
  return remotes;
}

/**
 * `origin`, where FinderGit reads the checks and everything else of a forge; without one, the remote
 * its branch follows, else the only one there is.
 */
export function remoteFor(remotes: Map<string, string>, upstream: string | null): string | null {
  // a remote's name can hold a slash: `team/fork` and not `team` for `team/fork/main`
  const followed = [...remotes.keys()]
    .filter((name) => upstream?.startsWith(`${name}/`))
    .sort((a, b) => b.length - a.length)[0];
  return remotes.get("origin") ?? remotes.get(followed) ?? (remotes.size === 1 ? [...remotes.values()][0] : null);
}

/** Hosts that answer git over the HTTPS port, and the site each belongs to. */
const SSH_OVER_HTTPS: Record<string, string> = {
  "ssh.github.com": "github.com",
  "altssh.gitlab.com": "gitlab.com",
  "altssh.bitbucket.org": "bitbucket.org",
};
const AZURE = new Set(["ssh.dev.azure.com", "vs-ssh.visualstudio.com"]);

/** A name of the internet's, or an address in figures. `github-work` is neither, nor is `github.com-work`. */
const SITE = /^(?:[a-z0-9-]+\.)+(?:[a-z]{2,}|xn--[a-z0-9-]+)$|^\d{1,3}(?:\.\d{1,3}){3}$/;
/** An alias that says GitHub itself: `github-work`, `github.com-work`, `gh`. Any other dot is another host's. */
const GITHUB_ALIAS = /^(?:[\w-]*github(?:\.com)?[\w-]*|gh)$/;

/**
 * The page of an address git takes: `https://…`, `ssh://…`, `git@host:owner/repo.git`. Over ssh the
 * host can be an alias of `~/.ssh/config`, which FinderGit asks ssh about and this does not. It is
 * GitHub when its name says so and FinderGit has read checks there, and otherwise not ours to guess:
 * those checks can be older than the remote, so they never move a host that has a name of its own.
 */
export function webPage(remote: string, hasGitHubChecks = false): string {
  // git's own rule for the short form: no `://`, and a `:` with no `/` before it
  const short = remote.includes("://") ? null : /^(?:[^/:]*@)?([^/:@]+):(.+)$/.exec(remote);
  let host: string;
  let path: string;
  /** `https:` or `http:`, when the address is already one of the web. */
  let web: string | undefined;
  if (short) {
    [, host, path] = short;
  } else {
    let url: URL;
    try {
      url = new URL(remote);
    } catch {
      throw new NoWebPage("Its remote is a folder, not an address on the web.");
    }
    if (url.protocol === "https:" || url.protocol === "http:") web = url.protocol;
    else if (!["ssh:", "git+ssh:", "ssh+git:", "git:"].includes(url.protocol)) {
      throw new NoWebPage("Its remote is not an address on the web.");
    }
    // the port is the web's only when the address is; what comes before the host can be a password
    host = web ? url.host : url.hostname;
    path = url.pathname;
  }
  // a whole name can end with DNS's own dot
  host = host.toLowerCase().replace(/\.(?=:\d+$|$)/, "");
  if (!web) host = SSH_OVER_HTTPS[host] ?? host;
  if (!web && hasGitHubChecks && !SITE.test(host) && GITHUB_ALIAS.test(host)) host = "github.com";
  // Azure's address over ssh is not its page with another scheme
  const azure = /^\/?v3\/([^/]+\/[^/]+)\/([^/]+)$/.exec(path);
  if (AZURE.has(host) && azure) {
    host = "dev.azure.com";
    path = `${azure[1]}/_git/${azure[2]}`;
  }
  if (!web && !SITE.test(host)) {
    throw new NoWebPage(`Its remote's host, "${clean(host, 80)}", is a name only this Mac's SSH configuration knows.`);
  }
  const page = new URL(`${web ?? "https:"}//${host}`);
  page.pathname = path
    .replace(/^\/+|\/+$/g, "")
    .replace(/\.git$/, "")
    .replace(/[?#]/g, encodeURIComponent);
  if (page.pathname === "/") throw new NoWebPage("Its remote names no repository.");
  return page.href;
}

/** Fails with a `NoWebPage`, or with what the disk said. */
export async function webPageOf(repository: Pick<Repository, "path" | "upstream" | "checksReadAt">): Promise<string> {
  const config = await configFile(repository.path)
    .then((file) => readFile(file, "utf8"))
    .catch((error: NodeJS.ErrnoException) => {
      throw error.code === "ENOENT" ? new NoWebPage("There is no repository in its folder any more.") : error;
    });
  const remote = remoteFor(remotesIn(config), repository.upstream);
  if (!remote) throw new NoWebPage("It has no remote.");
  // FinderGit reads checks from GitHub only
  return webPage(remote, repository.checksReadAt !== null);
}

/** Where GitHub lists a branch's commits with their checks. The remote can have moved since they were read. */
export function checksPage(page: string, branch: string): string {
  if (!["github.com", "www.github.com"].includes(new URL(page).hostname)) {
    throw new NoWebPage("Its remote is not on GitHub any more.");
  }
  return `${page}/commits/${branch.split("/").map(encodeURIComponent).join("/")}`;
}
