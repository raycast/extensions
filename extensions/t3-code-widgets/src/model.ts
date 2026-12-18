import { createHash } from "node:crypto";

export interface Thread {
  id: string;
  title: string;
  projectId?: string;
  activityRunStartedAt?: string | null;
  latestRunStartedAt?: string | null;
  latestRunCompletedAt?: string | null;
  runningSubagentCount?: number;
  pendingBackgroundTasks?: { kind: string }[];
  lineage?: { parentThreadId: string | null; relationshipToParent: string | null };
  providerInstanceId: string;
  modelSelection?: { model: string; instanceId?: string } | null;
  updatedAt: string;
  status: string;
  blockedOnThreadWait?: boolean;
  interactionMode?: string;
  activityRunStatus?: string | null;
  pendingRuntimeRequest?: { kind: string; blocking?: boolean; createdAt: string } | null;
  pendingGuestMessageCount?: number;
  hasActionableProposedPlan?: boolean;
  archivedAt?: string | null;
  deletedAt?: string | null;
}

export interface Project {
  id: string;
  title: string;
  workspaceRoot: string;
  faviconPath?: string | null;
  projectIcon?:
    | { kind: "emoji"; emoji: string }
    | { kind: "lucide"; name: string; color: string }
    | { kind: "monogram"; text: string; color: string }
    | null;
}

export interface Quota {
  id?: string;
  kind: string;
  label: string;
  usedPercent: number;
  resetsAt?: string;
  windowDurationMins?: number;
}

interface Limits {
  checkedAt?: string;
  credentialFingerprint?: string;
  windows: Quota[];
  needsUsageAccess?: boolean;
  unavailable?: unknown;
}

interface Account {
  email?: string;
  workspaceId?: string;
  plan?: string;
  label?: string;
}

export interface Provider {
  auth?: Account;
  instanceId: string;
  displayName?: string;
  driver: string;
  enabled: boolean;
  usageLimits?: Limits;
}

export interface Source {
  id: string;
  label: string;
  endpoint?: string;
  checkedAt?: string;
  accounts: (Account & { id: string; driver: string; usageLimits: Limits })[];
  quotaAccounts?: { id: string; label: string; providerInstanceId?: string; windows: Quota[] }[];
}

export interface Resources {
  cpuUtilization: number | null;
  totalMemoryBytes: number;
  availableMemoryBytes: number;
  diskFreeBytes?: number;
  diskTotalBytes?: number;
}

export type Device = "server" | "cloud" | "linux" | "desktop" | "laptop" | "mac-mini" | "mac-studio";

export interface Machine {
  device?: Device;
  id: string;
  name: string;
  online: boolean;
  local?: boolean;
  connected?: boolean;
  threads?: Thread[];
  projects?: ReadonlyMap<string, Project>;
  favicons?: ReadonlyMap<string, string>;
  providers?: Provider[];
  sources?: Source[];
  resources?: Resources;
  severe?: boolean;
}

function needsInput(t: Thread) {
  const kind = t.pendingRuntimeRequest?.kind;
  if (kind === "auth_refresh") return "Sign in";
  if (kind === "user_input" || kind === "mcp-elicitation") return "Input";
  if (kind && kind !== "dynamic_tool_call") return "Approval";
  if (t.pendingGuestMessageCount) return "Review";
  if (t.hasActionableProposedPlan && t.interactionMode === "plan" && !working(t)) return "Plan";
}

const workingStatuses = new Set(["preparing", "starting", "running", "waiting"]);

export function working(t: Thread) {
  if (t.archivedAt || t.deletedAt || t.blockedOnThreadWait) return false;
  if (
    t.pendingRuntimeRequest &&
    t.pendingRuntimeRequest.kind !== "dynamic_tool_call" &&
    t.pendingRuntimeRequest.blocking !== false
  )
    return false;
  return workingStatuses.has(t.activityRunStatus ?? t.status);
}

// A provider such as Antigravity can serve models from several families.
function threadModel(thread: Thread, machine: Machine) {
  const model = thread.modelSelection?.model;
  const instance = thread.modelSelection?.instanceId ?? thread.providerInstanceId;
  const provider = machine.providers?.find((p) => p.instanceId === instance);
  const driver = provider?.driver ?? instance;
  const slug = model?.split("/").pop() ?? "";
  let brand = driver;
  if (/^claude\b/i.test(slug)) brand = "claudeAgent";
  else if (/^gemini\b/i.test(slug)) brand = "gemini";
  else if (/^(gpt|codex|o[1-9])\b/i.test(slug)) brand = "codex";
  return { brand, label: model || provider?.displayName || driver };
}

export function elapsedTime(start: string | undefined, now = Date.now()) {
  if (!start) return;
  const seconds = Math.max(0, Math.floor((now - Date.parse(start)) / 1000));
  if (!Number.isFinite(seconds)) return;
  if (seconds < 60) return "<1m";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return minutes + "m";
  return Math.floor(minutes / 60) + "h " + (minutes % 60) + "m";
}

export function threadActivity(threads: Thread[]) {
  const children = new Map<string, number>();
  for (const t of threads) {
    const parent = t.lineage?.parentThreadId;
    if (parent && t.lineage?.relationshipToParent === "subagent" && working(t))
      children.set(parent, (children.get(parent) ?? 0) + 1);
  }
  return threads.flatMap((thread) => {
    if (thread.archivedAt || thread.deletedAt) return [];
    const input = needsInput(thread);
    // Background tasks and child threads can describe the same subagent.
    const subagents =
      thread.runningSubagentCount ??
      Math.max(
        thread.pendingBackgroundTasks?.filter((task) => task.kind === "subagent").length ?? 0,
        children.get(thread.id) ?? 0,
      );
    const active = working(thread) || subagents > 0;
    if (!input && !active) return [];
    const start = thread.activityRunStartedAt ?? (thread.latestRunCompletedAt ? null : thread.latestRunStartedAt);
    return [
      {
        thread,
        input,
        subagents,
        startedAt: active && start ? start : undefined,
        time: thread.pendingRuntimeRequest?.createdAt ?? thread.updatedAt,
      },
    ];
  });
}

// Raycast drops items after the twelfth, even on cards wide enough for more pages.
export function widgetRows<T>(items: readonly T[], preference: string | undefined) {
  const limit = Number(preference);
  return items.slice(0, [3, 6, 9, 12].includes(limit) ? limit : 9);
}

export function threadRows(machines: Machine[]) {
  const rows = machines
    .filter((m) => m.online)
    .flatMap((m) =>
      threadActivity(m.threads ?? []).map(({ thread: t, ...activity }) => {
        const project = t.projectId ? m.projects?.get(t.projectId) : undefined;
        return {
          ...activity,
          id: m.id + "/" + t.id,
          name: t.title || "Untitled thread",
          machine: m.name,
          machineId: m.id,
          local: !!m.local,
          device: m.device ?? "server",
          project,
          favicon: project && m.favicons?.get(project.id),
          model: threadModel(t, m),
          url: "t3code://threads/" + encodeURIComponent(m.id) + "/" + encodeURIComponent(t.id),
        };
      }),
    );
  const waiting = rows.filter((row) => row.input);
  // Parse each timestamp once instead of on every comparison.
  const times = new Map<string, number>();
  const time = (value: string) => {
    let parsed = times.get(value);
    if (parsed === undefined) times.set(value, (parsed = Date.parse(value)));
    return parsed;
  };
  return (waiting.length ? waiting : rows).sort((a, b) => time(b.time) - time(a.time));
}

// The same accounts are hashed on every update. Reuse digests, within a bound.
const usageIds = new Map<string, string>();

// Keep account details and source URLs out of widget IDs and launch contexts.
function usageId(...parts: string[]) {
  const key = JSON.stringify(parts);
  let id = usageIds.get(key);
  if (id === undefined) {
    if (usageIds.size >= 1000) usageIds.clear();
    id = "usage/" + createHash("sha256").update(key).digest("hex").slice(0, 24);
    usageIds.set(key, id);
  }
  return id;
}

function sourceId(machine: Machine, source: Source) {
  const url = source.endpoint && URL.canParse(source.endpoint) ? new URL(source.endpoint) : undefined;
  if (url && !/^(localhost$|127\.|\[::1\]$|0\.0\.0\.0$)|\.localhost$/.test(url.hostname)) {
    return usageId(url.href);
  }
  return machine.id + "/" + source.id;
}

// Some peers omit account details. Require multiple independent reset times for
// the same provider instance. Percentages and calendar boundaries are not identities.
function resetKey(driver: string, instanceId: string, windows: Quota[]) {
  const resets = windows.flatMap((w) => {
    const time = Date.parse(w.resetsAt ?? "");
    return Number.isFinite(time) ? [{ id: w.id ?? w.label, time }] : [];
  });
  if (new Set(resets.map((r) => r.time)).size < 2 || resets.every((r) => r.time % 60000 === 0)) return;
  return usageId(driver, instanceId, ...resets.map((r) => JSON.stringify([r.id, r.time])).sort());
}

function readings(machine: Machine) {
  const busy = new Set(machine.threads?.filter(working).map((t) => t.providerInstanceId));
  const providers = new Map<string, Provider>();
  for (const p of machine.providers ?? []) if (!providers.has(p.instanceId)) providers.set(p.instanceId, p);
  function reading(id: string, name: string, driver: string, limits?: Limits, auth?: Account) {
    const email = auth?.email?.trim().toLowerCase();
    const fingerprint = limits?.credentialFingerprint;
    const account = email
      ? usageId(driver, "email", email)
      : fingerprint
        ? usageId(driver, "credential", fingerprint)
        : null;
    return {
      id,
      name,
      driver,
      machine: machine.name,
      // Only the settings picker needs account details. Keep these out of widget rows.
      identity: [email, auth?.plan].filter(Boolean).join(" · "),
      multiplier: planMultiplier(auth?.plan ?? auth?.label),
      account,
      workspace: auth?.workspaceId,
      checked: Date.parse(limits?.checkedAt ?? "") || 0,
      windows: (limits?.windows ?? []).filter((w) => Number.isFinite(w.usedPercent)),
      hint: limits?.needsUsageAccess ? "Allow usage" : limits?.unavailable ? "Unavailable" : "No limits",
    };
  }
  const rows = (machine.providers ?? [])
    .filter((p) => p.enabled || busy.has(p.instanceId))
    .map((p) => ({
      ...reading(machine.id + "/" + p.instanceId, p.displayName || p.driver, p.driver, p.usageLimits, p.auth),
      active: busy.has(p.instanceId),
      reset: resetKey(p.driver, p.instanceId, p.usageLimits?.windows ?? []),
    }));
  for (const source of machine.sources ?? []) {
    const prefix = sourceId(machine, source);
    source.accounts.forEach((a, i) => {
      const name = source.label + " · " + a.driver + " " + (i + 1);
      const id = usageId(prefix, "account", a.id, a.workspaceId ?? "");
      rows.push({ ...reading(id, name, a.driver, a.usageLimits, a), active: false, reset: undefined });
    });
    for (const a of source.quotaAccounts ?? []) {
      const provider = a.providerInstanceId === undefined ? undefined : providers.get(a.providerInstanceId);
      const limits = { windows: a.windows, checkedAt: source.checkedAt };
      rows.push({
        ...reading(usageId(prefix, "quota", a.id), a.label, provider?.driver ?? "", limits),
        active: !!a.providerInstanceId && busy.has(a.providerInstanceId),
        reset: undefined,
      });
    }
  }
  return rows;
}

// A null entry marks a conflict. Never assign a partial identity to either candidate.
function rememberUnique(index: Map<string, string | null>, key: string, value: string) {
  if (!index.has(key)) index.set(key, value);
  else if (index.get(key) !== value) index.set(key, null);
}

export function providerRows(machines: Machine[], identities?: Map<string, string>) {
  const rows = machines.filter((m) => m.online).flatMap(readings);
  const workspaces = new Map<string, string | null>();
  for (const { account, workspace } of rows) {
    if (account && workspace) rememberUnique(workspaces, account, workspace);
  }
  const matches = new Map<string, string | null>();
  for (const row of rows) {
    if (!row.account) continue;
    const workspace = row.workspace ?? workspaces.get(row.account);
    if (workspace !== null) row.id = usageId(row.account, workspace ?? "");
    if (row.reset) rememberUnique(matches, row.reset, row.id);
  }
  const groups = new Map<string, typeof rows>();
  for (const row of rows) {
    let groupKey = row.id;
    if (!row.account && !row.workspace && row.reset) {
      const match = matches.get(row.reset);
      if (match !== null) groupKey = match ?? row.reset;
    }
    const group = groups.get(groupKey);
    if (group) group.push(row);
    else groups.set(groupKey, [row]);
  }
  return [...groups]
    .map(([groupKey, group]) => {
      // Reset timestamps only group current readings. Retain the independent
      // IDs so a peer can still identify this account when another goes offline.
      const references = [
        ...new Set(
          group.map((row) => {
            if (row.account && !row.workspace && workspaces.get(row.account) !== null) return usageId(row.account, "");
            return row.id;
          }),
        ),
      ].sort();
      const id = group.find((row) => row.account)?.id ?? references[0];
      // Select one snapshot, never combine percentages or mix reset times across hosts.
      const best = group.reduce((a, b) => {
        if (!!a.windows.length !== !!b.windows.length) return a.windows.length ? a : b;
        return b.checked > a.checked ? b : a;
      });
      if (identities) identities.set(id, best.identity || group.find((r) => r.identity)?.identity || "");
      return {
        id,
        references,
        // Recognize pre-upgrade selections while their old quota window is still visible.
        legacyId: id === groupKey ? undefined : groupKey,
        name: group[0].name,
        driver: best.driver,
        multiplier: best.multiplier ?? group.find((r) => r.multiplier)?.multiplier ?? 1,
        machine: [...new Set(group.map((r) => r.machine))].join(", "),
        active: group.some((r) => r.active),
        windows: best.windows,
        hint: best.hint,
      };
    })
    .sort((a, b) => Number(b.active) - Number(a.active) || a.name.localeCompare(b.name));
}

function planMultiplier(plan?: string) {
  const match = plan?.match(/(?:^|[\s(_-])(\d+(?:\.\d+)?)\s*[x×](?=$|[\s)_-])/i);
  const value = Number(match?.[1]);
  return Number.isFinite(value) && value > 0 ? value : undefined;
}

export function period(w: Quota) {
  const mins = w.windowDurationMins;
  if (w.kind === "weekly") return "7d";
  if (w.kind === "monthly") return "1mo";
  if (mins && mins > 0) {
    if (mins % 1440 === 0) return mins / 1440 + "d";
    return mins % 60 === 0 ? mins / 60 + "h" : mins + "m";
  }
  return w.kind === "session" ? "Now" : w.label;
}

export function quotaLabel(w: Quota) {
  return w.label.replace(/\bsession\b/gi, period(w));
}

export function remainingPercent(w: Quota) {
  return Math.max(0, Math.min(100, 100 - w.usedPercent));
}

// Multiple model-specific limits may share a window. Surface the one with the least quota left.
export function summaryWindows(windows: Quota[]) {
  const byKind = new Map<string, Quota>();
  for (const window of windows) {
    const key = window.kind === "other" ? window.label : window.kind;
    if ((byKind.get(key)?.usedPercent ?? -1) < window.usedPercent) byKind.set(key, window);
  }
  return [...byKind.values()].slice(0, 2);
}

export function health(m: Machine) {
  const r = m.online ? m.resources : undefined;
  const cpu = r?.cpuUtilization;
  const ram = r && r.totalMemoryBytes > 0 ? 1 - r.availableMemoryBytes / r.totalMemoryBytes : null;
  const disk = r?.diskTotalBytes && r.diskFreeBytes != null ? 1 - r.diskFreeBytes / r.diskTotalBytes : null;
  const overloaded = m.severe || (cpu ?? 0) >= 0.9 || (ram ?? 0) >= 0.9;
  return {
    status: !m.online ? "Inactive" : overloaded ? "Overloaded" : "Active",
    cpu: percent(cpu),
    ram: percent(ram),
    disk: percent(disk),
    diskFree: bytes(r?.diskFreeBytes),
    running: m.online ? m.threads?.filter(working).length : undefined,
  };
}

// Readings T3 Code reports for every machine through server.getHostResources.
export const machineMetrics = ["cpu", "memory", "diskSpace", "diskUsage", "threads"] as const;
export type MachineMetric = (typeof machineMetrics)[number];
export const defaultMetrics: MachineMetric[] = ["cpu", "memory", "threads"];

const validMetrics = new Set<string>(machineMetrics);

// Up to three distinct metrics, in the order chosen. Blank or unknown choices are skipped.
export function chosenMetrics(choices: (string | undefined)[]) {
  return [...new Set(choices.filter((c): c is MachineMetric => !!c && validMetrics.has(c)))].slice(0, 3);
}

// 0: reachable with readings, 1: reachable but not linked yet, 2: offline.
function reachability(m: Machine) {
  if (!m.online) return 2;
  return m.local || m.connected ? 0 : 1;
}

// Drops hidden machines and, when asked, moves linked machines first and offline ones
// last, keeping T3's order within each group.
export function arrangeMachines(machines: Machine[], connectedFirst: boolean, hidden?: ReadonlySet<string>) {
  const shown = hidden?.size ? machines.filter((m) => !hidden.has(m.id)) : machines;
  return connectedFirst ? [...shown].sort((a, b) => reachability(a) - reachability(b)) : shown;
}

const units = ["B", "KB", "MB", "GB", "TB", "PB"];

function bytes(value?: number) {
  if (value == null || !Number.isFinite(value) || value < 0) return "—";
  let i = 0;
  while (value >= 1000 && i < units.length - 1) {
    value /= 1000;
    i++;
  }
  return (value >= 100 || i === 0 ? Math.round(value) : value.toFixed(1)) + " " + units[i];
}

function percent(value?: number | null) {
  return value != null && Number.isFinite(value) ? Math.round(100 * Math.min(1, Math.max(0, value))) + "%" : "—";
}
