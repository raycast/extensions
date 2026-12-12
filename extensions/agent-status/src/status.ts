import { Color, Icon } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { watch } from "node:fs";
import type { FSWatcher } from "node:fs";
import { mkdir, readdir, readFile, stat, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { useEffect, useMemo } from "react";
import { withSavedCodexThreads } from "./codex-threads";
import { filterOtherSessions } from "./saved-sessions";
import { conversationRefreshInterval } from "./session-catalog";

export const sources = {
  "claude-cli": "Claude Code",
  "claude-desktop": "Claude Desktop · Code",
  "codex-desktop": "Codex Desktop",
  "codex-cli": "Codex CLI",
  "antigravity-app": "Antigravity · App / IDE",
  "antigravity-cli": "Antigravity CLI",
  "antigravity-ide": "Antigravity IDE",
  "grok-cli": "Grok Build CLI",
  "cursor-agents": "Cursor / Grok Agents",
  "gemini-cli": "Gemini CLI",
  opencode: "OpenCode",
  qoder: "Qoder",
  trae: "TRAE",
  "claude-unknown": "Claude Code · Source unknown",
  "codex-unknown": "Codex · Source unknown",
  "antigravity-unknown": "Antigravity · Source unknown",
} as const;

export const states = {
  waiting: {
    label: "Needs you",
    icon: Icon.ExclamationMark,
    color: Color.Orange,
    rank: 0,
  },
  error: { label: "Error", icon: Icon.XMarkCircle, color: Color.Red, rank: 1 },
  working: {
    label: "Working",
    icon: Icon.CircleFilled,
    color: Color.Green,
    rank: 2,
  },
  retrying: {
    label: "Retrying",
    icon: Icon.ArrowClockwise,
    color: Color.Orange,
    rank: 3,
  },
  done: { label: "Done", icon: Icon.CheckCircle, color: Color.Blue, rank: 5 },
  interrupted: {
    label: "Interrupted",
    icon: Icon.Pause,
    color: Color.SecondaryText,
    rank: 6,
  },
  unconfirmed: {
    label: "Check Status",
    icon: Icon.QuestionMarkCircle,
    color: Color.SecondaryText,
    rank: 4,
  },
  idle: {
    label: "Idle",
    icon: Icon.Circle,
    color: Color.SecondaryText,
    rank: 7,
  },
  closed: {
    label: "Closed",
    icon: Icon.Circle,
    color: Color.SecondaryText,
    rank: 8,
  },
} as const;

type Status = keyof typeof states;
type Source = keyof typeof sources;
const attentionLabels = {
  approval: "Approval needed",
  question: "Question",
  review: "Review needed",
  input: "Needs you",
} as const;
export type Session = {
  id: string;
  state: Status;
  surface: Source;
  project: string;
  updatedAt: number;
  lastUsedAt?: number;
  sessionRef?: string;
  terminalRef?: string;
  workdir?: string;
  title?: string;
  parentId?: string;
  kind?: string;
  attention?: keyof typeof attentionLabels;
  approvalPending?: true;
};

const minute = 60_000;
export const day = 24 * 60 * minute;
const dataDir = join(
  homedir(),
  "Library",
  "Application Support",
  "Agent Status",
);
const stateDir = join(dataDir, "sessions");
const hiddenDir = join(dataDir, "hidden-until-next-use");

function isSession(value: unknown, filename: string): value is Session {
  if (!value || typeof value !== "object") return false;
  const item = value as Session;
  return (
    item.id + ".json" === filename &&
    Object.hasOwn(states, item.state) &&
    Object.hasOwn(sources, item.surface) &&
    typeof item.project === "string" &&
    (item.title === undefined || typeof item.title === "string") &&
    Number.isFinite(item.updatedAt) &&
    (item.lastUsedAt === undefined || Number.isFinite(item.lastUsedAt)) &&
    (item.kind === undefined || typeof item.kind === "string") &&
    (item.attention === undefined ||
      Object.hasOwn(attentionLabels, item.attention)) &&
    (item.sessionRef === undefined || typeof item.sessionRef === "string") &&
    (item.workdir === undefined || typeof item.workdir === "string") &&
    (item.terminalRef === undefined || typeof item.terminalRef === "string")
  );
}

const sessionFilename = /^[\da-f]{64}\.json$/;
const statusPollInterval = 1_500;
const approvalGracePeriod = 3_000;

export async function hideUntilNextUse(id: string) {
  if (!sessionFilename.test(id + ".json"))
    throw new Error("Invalid session ID");
  await mkdir(hiddenDir, { recursive: true, mode: 0o700 });
  await writeFile(join(hiddenDir, id), "", { mode: 0o600 });
}

async function filterHiddenSessions(sessions: Session[]) {
  const hidden = new Set(
    await readdir(hiddenDir).catch((error: NodeJS.ErrnoException) => {
      if (error.code === "ENOENT") return [];
      throw error;
    }),
  );
  const filtered = await Promise.all(
    sessions.map(async (session) => {
      if (!hidden.has(session.id)) return session;
      const marker = await stat(join(hiddenDir, session.id)).catch(
        (error: NodeJS.ErrnoException) => {
          if (error.code === "ENOENT") return undefined;
          throw error;
        },
      );
      if (!marker || (session.lastUsedAt ?? 0) > marker.mtimeMs) return session;
    }),
  );
  return filtered.filter((session) => session !== undefined);
}

async function directoryRevision() {
  const info = await stat(stateDir).catch(() => undefined);
  return info && `${info.ino}:${info.mtimeMs}:${info.ctimeMs}`;
}

function attentionTimeout(item: Session) {
  if (item.state === "waiting") return 4 * 60 * minute;
  if (item.state === "working" || item.state === "retrying") return 30 * minute;
}

function createSessionReader(maxAge: number, respectHidden = false) {
  const records = new Map<string, Session>();
  let dirty = new Set<string>();
  let watcher: FSWatcher | undefined;
  let scanAt = 0;
  let refreshAt = 0;
  let indexedRevision: string | undefined;
  let recheckThreads = false;
  let pending: Promise<Session[]> | undefined;

  function stop() {
    watcher?.close();
    watcher = undefined;
    scanAt = 0;
  }

  function startWatch() {
    if (watcher) return;
    try {
      watcher = watch(stateDir, { persistent: false }, (_event, name) => {
        if (!name) scanAt = 0;
        else if (sessionFilename.test(name)) dirty.add(name);
      });
      watcher.on("error", stop);
    } catch {
      // The next scan can start a watcher if the directory appears later.
    }
  }

  async function readRecord(name: string, now: number) {
    const path = join(stateDir, name);
    const id = name.slice(0, -5);
    try {
      const info = await stat(path);
      if (now - info.mtimeMs <= maxAge) {
        const item: unknown = JSON.parse(await readFile(path, "utf8"));
        if (isSession(item, name) && now - item.updatedAt <= maxAge) {
          records.set(id, item);
          return;
        }
      }
    } catch (error) {
      if (
        !(error instanceof SyntaxError) &&
        (error as NodeJS.ErrnoException).code !== "ENOENT"
      )
        throw error;
    }
    records.delete(id);
  }

  async function update() {
    startWatch();
    const revision = await directoryRevision();
    const now = Date.now();
    const changed = dirty;
    const force = recheckThreads;
    recheckThreads = false;
    dirty = new Set();
    if (revision !== indexedRevision && changed.size === 0) scanAt = 0;
    try {
      if (now >= scanAt) {
        // Reconcile periodically in case the filesystem drops a notification.
        scanAt = watcher ? now + 2 * minute : now + statusPollInterval;
        const names = await readdir(stateDir);
        for (const name of names)
          if (sessionFilename.test(name)) changed.add(name);
        const present = new Set(names);
        for (const id of records.keys()) {
          if (!present.has(id + ".json")) records.delete(id);
        }
      }
      const names = [...changed];
      for (let i = 0; i < names.length; i += 64) {
        await Promise.all(
          names.slice(i, i + 64).map((name) => readRecord(name, now)),
        );
      }
    } catch (error) {
      scanAt = now + statusPollInterval;
      refreshAt = scanAt;
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      records.clear();
    }
    indexedRevision = revision;

    refreshAt = scanAt;
    for (const [id, item] of records) {
      const expires = item.updatedAt + maxAge + 1;
      if (expires <= now) {
        records.delete(id);
        continue;
      }
      refreshAt = Math.min(refreshAt, expires);
      const timeout = attentionTimeout(item);
      if (timeout !== undefined && item.updatedAt + timeout >= now)
        refreshAt = Math.min(refreshAt, item.updatedAt + timeout + 1);
      const confirmAt = item.updatedAt + approvalGracePeriod;
      if (item.approvalPending && confirmAt > now)
        refreshAt = Math.min(refreshAt, confirmAt);
    }
    if (records.size)
      refreshAt = Math.min(refreshAt, now + conversationRefreshInterval);
    const savedSessions = await withSavedCodexThreads(
      currentStates(records, now),
      force,
    );
    const checkedSessions = await filterOtherSessions(savedSessions, force);
    const sessions = collapseThreads(
      checkedSessions.map((session) =>
        session.state === "waiting" &&
        session.approvalPending &&
        now < session.updatedAt + approvalGracePeriod
          ? { ...session, state: "working", attention: undefined }
          : session,
      ),
    );
    return respectHidden ? filterHiddenSessions(sessions) : sessions;
  }

  function needsRefresh() {
    return dirty.size > 0 || Date.now() >= Math.min(scanAt, refreshAt);
  }

  return {
    read: () =>
      (pending ??= update().finally(() => {
        pending = undefined;
      })),
    needsRefresh,
    checkForChanges: async () => {
      if (needsRefresh()) return true;
      // Hook updates replace files atomically, so even a missed event changes the directory.
      if ((await directoryRevision()) !== indexedRevision && !pending) {
        scanAt = 0;
        return true;
      }
      return needsRefresh();
    },
    stop,
    rescan: () => {
      recheckThreads = true;
      scanAt = 0;
    },
  };
}

function currentStates(records: ReadonlyMap<string, Session>, now: number) {
  return [...records.values()].map((item): Session => {
    const parent = item.parentId ? records.get(item.parentId) : undefined;
    if (
      item.state === "working" ||
      item.state === "waiting" ||
      item.state === "retrying"
    ) {
      if (
        parent &&
        ["done", "closed", "interrupted", "error", "idle"].includes(
          parent.state,
        ) &&
        parent.updatedAt >= item.updatedAt
      )
        return { ...item, state: "unconfirmed" };
      const timeout = attentionTimeout(item);
      if (timeout !== undefined && now - item.updatedAt > timeout)
        return { ...item, state: "unconfirmed" };
    }
    return item;
  });
}

export function byRecent(a: Session, b: Session) {
  return b.updatedAt - a.updatedAt || a.id.localeCompare(b.id);
}

export function byPriority(a: Session, b: Session) {
  return states[a.state].rank - states[b.state].rank || byRecent(a, b);
}

function collapseThreads(sessions: Session[]) {
  const visible: Session[] = [];
  const threads = new Map<string, Session[]>();
  for (const session of sessions) {
    const thread = session.parentId ?? session.id;
    const rows = threads.get(thread);
    if (!rows) {
      threads.set(thread, [session]);
    } else {
      rows.push(session);
    }
  }

  for (const rows of threads.values()) {
    const parent = rows.find((session) => !session.parentId);
    const ranked = rows.sort(byPriority);
    if (!parent) {
      const session = ranked[0];
      visible.push({
        ...session,
        id: session.parentId ?? session.id,
        parentId: undefined,
        kind: undefined,
      });
      continue;
    }
    const needsAttention = ranked.find(
      (session) =>
        session.parentId &&
        ["waiting", "error", "working", "retrying"].includes(session.state) &&
        states[session.state].rank < states[parent.state].rank &&
        (!["done", "closed", "interrupted", "idle"].includes(parent.state) ||
          session.updatedAt > parent.updatedAt),
    );
    visible.push(
      needsAttention
        ? {
            ...parent,
            state: needsAttention.state,
            attention: needsAttention.attention,
            updatedAt: needsAttention.updatedAt,
          }
        : parent,
    );
  }
  return visible;
}

export function useSessions(maxAge = day, respectHidden = false) {
  const reader = useMemo(
    () => createSessionReader(maxAge, respectHidden),
    [maxAge, respectHidden],
  );
  const { data, error, revalidate } = usePromise(reader.read, [], {
    onError: () => {},
  });
  useEffect(() => {
    let stopped = false;
    let timer = setTimeout(poll, statusPollInterval);
    async function poll() {
      try {
        if ((await reader.checkForChanges()) && !stopped) await revalidate();
      } finally {
        if (!stopped) timer = setTimeout(poll, statusPollInterval);
      }
    }
    return () => {
      stopped = true;
      clearTimeout(timer);
      reader.stop();
    };
  }, [reader, revalidate]);
  return {
    sessions: data ?? [],
    loading: data === undefined && error === undefined,
    error: Boolean(error),
    reload: () => {
      reader.rescan();
      return revalidate();
    },
  };
}

export function sessionTitle(item: Session) {
  return item.kind
    ? `${item.project || "Session"} · ${item.kind}`
    : item.project || sources[item.surface];
}

export function conversationTitle(
  item: Session,
  titles: ReadonlyMap<string, string>,
) {
  if (item.parentId) {
    const parentTitle = titles.get(item.parentId);
    if (parentTitle) return `${parentTitle} · ${item.kind || "Subagent"}`;
  }
  return item.title || titles.get(item.id);
}

export function stateIcon(state: Status) {
  return { source: states[state].icon, tintColor: states[state].color };
}

export function stateLabel(session: Session) {
  if (session.state === "waiting" && session.attention)
    return attentionLabels[session.attention];
  return states[session.state].label;
}
