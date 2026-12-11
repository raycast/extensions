import { Color, Icon } from "@raycast/api";
import { readdir, readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { useCallback, useEffect, useState } from "react";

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
  sessionRef?: string;
  terminalRef?: string;
  title?: string;
  parentId?: string;
  kind?: string;
  attention?: keyof typeof attentionLabels;
};

const minute = 60_000;
export const day = 24 * 60 * minute;
const stateDir = join(
  homedir(),
  "Library",
  "Application Support",
  "Agent Status",
  "sessions",
);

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
    (item.kind === undefined || typeof item.kind === "string") &&
    (item.attention === undefined ||
      Object.hasOwn(attentionLabels, item.attention)) &&
    (item.sessionRef === undefined || typeof item.sessionRef === "string") &&
    (item.terminalRef === undefined || typeof item.terminalRef === "string")
  );
}

async function readSessions(maxAge: number): Promise<Session[]> {
  let files;
  try {
    files = await readdir(stateDir);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }
  const now = Date.now();
  const records = new Map<string, Session>();
  const names = files.filter((filename) =>
    /^[\da-f]{64}\.json$/.test(filename),
  );
  for (let i = 0; i < names.length; i += 64) {
    const batch = await Promise.all(
      names.slice(i, i + 64).map(async (filename) => {
        try {
          const item: unknown = JSON.parse(
            await readFile(join(stateDir, filename), "utf8"),
          );
          if (isSession(item, filename) && now - item.updatedAt <= maxAge)
            return item;
        } catch (error) {
          if (
            !(error instanceof SyntaxError) &&
            (error as NodeJS.ErrnoException).code !== "ENOENT"
          )
            throw error;
        }
      }),
    );
    for (const item of batch) if (item) records.set(item.id, item);
  }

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
      const timeout = item.state === "waiting" ? 4 * 60 * minute : 30 * minute;
      if (now - item.updatedAt > timeout)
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

export function useSessions(maxAge = day) {
  const [snapshot, setSnapshot] = useState<{
    sessions: Session[];
    loading: boolean;
    error: boolean;
  }>({
    sessions: [],
    loading: true,
    error: false,
  });
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    let previous: string | undefined;
    async function update() {
      try {
        const sessions = await readSessions(maxAge);
        const key = JSON.stringify(sessions);
        if (active && key !== previous) {
          previous = key;
          setSnapshot({ sessions, loading: false, error: false });
        }
      } catch {
        if (active && previous !== "error") {
          previous = "error";
          setSnapshot({ sessions: [], loading: false, error: true });
        }
      } finally {
        if (active) timer = setTimeout(update, 1_500);
      }
    }
    void update();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [refresh, maxAge]);
  const reload = useCallback(() => setRefresh((value) => value + 1), []);
  return { ...snapshot, reload };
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
