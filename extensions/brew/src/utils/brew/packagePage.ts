/**
 * The web page for a package's formula or cask. formulae.brew.sh publishes core
 * and cask only, so a third-party tap's package links to its file in the tap's
 * repository instead.
 */

import { readFileSync } from "node:fs";
import type { Cask, Formula } from "../types";
import { isCask, thirdPartyTapOf } from "./helpers";
import { brewPath } from "./paths";
import { cloneUrl } from "./tapPreflight";

/**
 * A clone URL's web page, without credentials or `.git`. Undefined for a local
 * path. Parsed with `URL`, not a pattern: a username can be an email address, and
 * splitting at the wrong `@` would leave its token in a link the user copies.
 */
export function webUrl(remote: string): string | undefined {
  // git's `user@host:path` shorthand is not a URL.
  const scp = remote.includes("://") ? null : /^[^/]*@([^/:@]+):(.+)$/.exec(remote);
  let url: URL;
  try {
    url = new URL(scp ? `ssh://${scp[1]}/${scp[2]}` : remote);
  } catch {
    return undefined;
  }
  if (!url.hostname) return undefined;
  // An SSH port says nothing about the web server's, so only a web URL keeps its own.
  const origin = /^https?:$/.test(url.protocol) ? `${url.protocol}//${url.host}` : `https://${url.hostname}`;
  return `${origin}${url.pathname.replace(/\/+$/, "").replace(/\.git$/i, "")}`;
}

/** `origin`'s URL in a git config file. */
export function originUrl(config: string): string | undefined {
  const section = /^\[remote "origin"\]\n((?:[^[].*\n?|\n)*)/m.exec(config)?.[1];
  return section && /^\s*url\s*=\s*(.+?)\s*$/m.exec(section)?.[1];
}

/**
 * Where a tap was cloned from. A tap added with a URL need not follow the
 * `homebrew-` naming (`jundot/omlx`), so its own git config is what knows. Read
 * from disk because panels build synchronously, and not remembered, because a tap
 * can be removed and re-added from another repository while a command is open.
 */
function tapRemote(tap: string): string | undefined {
  const [user, repo] = tap.split("/");
  // Homebrew's repository is the prefix itself on Apple silicon, and `Homebrew` under it on Intel.
  for (const library of ["Library", "Homebrew/Library"]) {
    try {
      return originUrl(readFileSync(brewPath(`${library}/Taps/${user}/homebrew-${repo}/.git/config`), "utf8"));
    } catch {
      // Not tapped, or not at this location.
    }
  }
  return undefined;
}

export function packagePageUrl(item: Cask | Formula, remoteOf = tapRemote): string {
  const tap = thirdPartyTapOf(item);
  if (!tap) return `https://formulae.brew.sh/${isCask(item) ? `cask/${item.token}` : `formula/${item.name}`}`;
  const conventional = cloneUrl({ tap });
  const repository = webUrl(remoteOf(tap) ?? conventional) ?? conventional;
  return item.ruby_source_path && repository.startsWith("https://github.com/")
    ? `${repository}/blob/HEAD/${encodeURI(item.ruby_source_path)}`
    : repository;
}
