import { homedir } from "os";
import path from "path";
import type { SourceId } from "../sources";

export type ProjectKind = "folder" | "workspace" | "file";

/** A project that lives on a remote machine (SSH, WSL, dev container). */
export interface RemoteTarget {
  /** Remote authority as stored by the editor, e.g. `ssh-remote+myhost`. */
  authority: string;
  /** Original `vscode-remote://…` URI, used to reopen the workspace. */
  uri: string;
  /** Path on the remote machine. */
  path: string;
}

/** A project, unified across every data source. */
export interface Project {
  /** Stable identity used for de-duplication: the absolute path, or the remote URI. */
  id: string;
  name: string;
  /** Absolute path, preserving the casing used on disk (remote path for remotes). */
  path: string;
  /** `~/dev/acme` for local projects, `ssh://host /srv/app` for remote ones. */
  displayPath: string;
  kind: ProjectKind;
  /** Every source that knows about this project. */
  sources: SourceId[];
  /** Best rank reported by a source (0 = most recently opened there). */
  rank?: number;
  /** Epoch milliseconds of the last known opening, when known. */
  lastOpenedAt?: number;
  /** How many times the project was opened through this extension. */
  frequency: number;
  /** Detected stack, only known for projects found by scanning. */
  technology?: string;
  /** Epoch milliseconds of the moment the project was pinned. */
  pinnedAt?: number;
  /** Set for SSH / WSL / container workspaces, which have no local directory. */
  remote?: RemoteTarget;
  /**
   * Set when the local path no longer exists on disk. Such projects stay in the
   * list, greyed out, so a deleted folder in editor history is explained instead
   * of silently disappearing. Remote projects are never marked.
   */
  missing?: boolean;
}

export interface ProjectInput {
  path: string;
  kind?: ProjectKind;
  source: SourceId;
  rank?: number;
  technology?: string;
  remote?: RemoteTarget;
}

export function createProject(input: ProjectInput): Project {
  const kind = input.kind ?? defaultKind(input.path);

  if (input.remote) {
    return {
      id: remoteProjectId(input.remote.uri),
      name: projectName(input.remote.path, kind),
      path: input.remote.path,
      displayPath: remoteDisplayPath(input.remote),
      kind,
      sources: [input.source],
      rank: input.rank,
      frequency: 0,
      remote: input.remote,
    };
  }

  const absolutePath = path.resolve(input.path);

  return {
    id: projectId(absolutePath),
    name: projectName(absolutePath, kind),
    path: absolutePath,
    displayPath: tildify(absolutePath),
    kind,
    sources: [input.source],
    rank: input.rank,
    frequency: 0,
    technology: input.technology,
  };
}

/**
 * Directory that stands for the project on disk: the folder itself, or the
 * containing folder for a workspace file and a single file. Terminals and file
 * managers need a directory — a `.code-workspace` file is not one.
 */
export function projectDirectory(project: Project): string {
  return project.kind === "folder" ? project.path : path.dirname(project.path);
}

function defaultKind(target: string): ProjectKind {
  return target.endsWith(".code-workspace") ? "workspace" : "folder";
}

/**
 * Identity of a project. Paths are normalized (no trailing separator, resolved
 * segments) so that the same folder coming from two editors collapses into one
 * entry. Windows paths are compared case-insensitively because that file system
 * is.
 */
export function projectId(absolutePath: string): string {
  const normalized = path.normalize(absolutePath).replace(/[\\/]+$/, "");
  return process.platform === "win32" ? normalized.toLowerCase() : normalized;
}

/** Identity of a remote project: the URI, without a trailing separator. */
export function remoteProjectId(uri: string): string {
  return uri.replace(/[\\/]+$/, "");
}

export function projectName(projectPath: string, kind: ProjectKind): string {
  const base = path.posix.basename(projectPath.replace(/\\/g, "/"));
  if (kind === "workspace" && base.endsWith(".code-workspace")) {
    return base.slice(0, -".code-workspace".length);
  }

  return base || projectPath;
}

export function tildify(absolutePath: string): string {
  const home = homedir();
  if (absolutePath === home) {
    return "~";
  }

  const withForwardSlashes = absolutePath.replace(/\\/g, "/");
  const normalizedHome = home.replace(/\\/g, "/");

  return withForwardSlashes.startsWith(`${normalizedHome}/`)
    ? `~${withForwardSlashes.slice(normalizedHome.length)}`
    : withForwardSlashes;
}

export function remoteDisplayPath(remote: RemoteTarget): string {
  return `${formatRemoteAuthority(remote.authority)} ${remote.path}`;
}

/** `ssh-remote+host` → `ssh://host`, `wsl+Ubuntu` → `wsl://Ubuntu`. */
export function formatRemoteAuthority(authority: string): string {
  if (authority.startsWith("ssh-remote+")) {
    return `ssh://${sshTargetHost(authority)}`;
  }

  if (authority.startsWith("wsl+")) {
    return `wsl://${authority.slice("wsl+".length)}`;
  }

  if (authority.startsWith("attached-container+") || authority.startsWith("dev-container+")) {
    return "container";
  }

  return authority;
}

/**
 * Host a remote authority connects to: `ssh-remote+myhost` → `myhost`, and the
 * hex-encoded form some builds store → `user@host`. Anything that is not an SSH
 * authority is returned as it is.
 */
export function sshTargetHost(authority: string): string {
  const target = authority.startsWith("ssh-remote+") ? authority.slice("ssh-remote+".length) : authority;
  return decodeSshTarget(target) ?? target;
}

/**
 * Some builds serialize the SSH target as hex-encoded JSON
 * (`ssh-remote+7b22686f73744e616d65223a22…`); decode it to `user@host`.
 */
function decodeSshTarget(target: string): string | undefined {
  if (!/^7b22[0-9a-f]+$/i.test(target)) {
    return undefined;
  }

  try {
    const parsed = JSON.parse(Buffer.from(target, "hex").toString("utf8")) as { hostName?: string; user?: string };
    if (!parsed.hostName) {
      return undefined;
    }

    return parsed.user ? `${parsed.user}@${parsed.hostName}` : parsed.hostName;
  } catch {
    return undefined;
  }
}
