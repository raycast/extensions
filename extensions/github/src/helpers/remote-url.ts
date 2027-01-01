/**
 * The protocol a git remote URL uses when it points at `nameWithOwner` on github.com: `"ssh"` for
 * scp-style (`git@github.com:owner/name`) or `ssh://` URLs, `"https"` for HTTPS, and `undefined` for
 * anything else (a fork, another host, an SSH host alias, a local path). Owner and name compare
 * case-insensitively, as GitHub does.
 */
export function gitHubRemoteProtocolFor(remoteUrl: string, nameWithOwner: string): "https" | "ssh" | undefined {
  const url = remoteUrl.trim();
  const scp = /^[^@/\s]+@github\.com:(.+)$/i.exec(url);
  let protocol: "https" | "ssh";
  let path: string;
  if (scp) {
    protocol = "ssh";
    path = scp[1];
  } else {
    let parsed: URL;
    try {
      parsed = new URL(url);
    } catch {
      return undefined;
    }
    if (parsed.hostname.toLowerCase() !== "github.com") return undefined;
    if (parsed.protocol === "ssh:") protocol = "ssh";
    else if (parsed.protocol === "https:") protocol = "https";
    else return undefined;
    path = parsed.pathname;
  }
  const normalized = path
    .replace(/^\/+|\/+$/g, "")
    .replace(/\.git$/i, "")
    .toLowerCase();
  return normalized === nameWithOwner.toLowerCase() ? protocol : undefined;
}
