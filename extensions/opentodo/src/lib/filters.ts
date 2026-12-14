import type {
  CustomFieldDef,
  Label,
  Project,
  Section,
  Task,
  Workspace,
} from "../api/types";
import {
  addDaysYmd,
  getLocalToday,
  isSectorCarriedOver,
  isTaskDeferred,
  isTaskOverdue,
  isTaskSomeday,
} from "./dates";
import { safeText } from "./e2ee";
import {
  computeTaskAvailability,
  isTaskAvailable,
  TaskAvailabilityMap,
} from "./urgency";
import { ALL_WORKSPACES_ID, WorkspacePartitioner } from "./workspaces";

export interface FilterEvalContext {
  tasks: Task[];
  projects: Project[];
  sections: Section[];
  labels: Label[];
  workspaces: Workspace[];
  fields: CustomFieldDef[];
  activeWorkspaceId: string;
  today?: string;
  partitioner?: WorkspacePartitioner;
  availability?: TaskAvailabilityMap;
}

type AstNode =
  | { type: "or"; left: AstNode; right: AstNode }
  | { type: "and"; left: AstNode; right: AstNode }
  | { type: "not"; operand: AstNode }
  | { type: "term"; raw: string };

type Token =
  | { kind: "lparen" }
  | { kind: "rparen" }
  | { kind: "and" }
  | { kind: "or" }
  | { kind: "not" }
  | { kind: "term"; value: string };

function tokenize(query: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  const len = query.length;

  while (i < len) {
    const ch = query[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if (ch === "(") {
      tokens.push({ kind: "lparen" });
      i++;
      continue;
    }
    if (ch === ")") {
      tokens.push({ kind: "rparen" });
      i++;
      continue;
    }
    if (ch === "&") {
      tokens.push({ kind: "and" });
      i++;
      if (query[i] === "&") i++;
      continue;
    }
    if (ch === "|") {
      tokens.push({ kind: "or" });
      i++;
      if (query[i] === "|") i++;
      continue;
    }
    if (ch === "!" && query[i + 1] !== "=") {
      tokens.push({ kind: "not" });
      i++;
      continue;
    }

    // Read a term (can contain spaces inside quotes or multi-word keywords like "no date", "due before ...")
    let buf = "";
    let inQuotes = false;
    while (i < len) {
      const c = query[i];
      if (c === '"') {
        inQuotes = !inQuotes;
        buf += c;
        i++;
        continue;
      }
      if (
        !inQuotes &&
        (c === "(" ||
          c === ")" ||
          c === "&" ||
          c === "|" ||
          (c === "!" && query[i + 1] !== "="))
      ) {
        break;
      }
      buf += c;
      i++;
    }
    const trimmed = buf.trim();
    if (trimmed) {
      tokens.push({ kind: "term", value: trimmed });
    }
  }

  return tokens;
}

export function parseFilterQuery(query: string): AstNode | null {
  const tokens = tokenize(query);
  if (tokens.length === 0) return null;
  let pos = 0;

  function peek(): Token | undefined {
    return tokens[pos];
  }

  function parsePrimary(): AstNode | null {
    const tok = peek();
    if (!tok) return null;
    if (tok.kind === "lparen") {
      pos++;
      const expr = parseOr();
      if (!expr || peek()?.kind !== "rparen") return null;
      pos++;
      return expr;
    }
    if (tok.kind === "term") {
      pos++;
      return { type: "term", raw: tok.value };
    }
    return null;
  }

  function parseNot(): AstNode | null {
    if (peek()?.kind === "not") {
      pos++;
      const operand = parseNot();
      return operand ? { type: "not", operand } : null;
    }
    return parsePrimary();
  }

  function parseAnd(): AstNode | null {
    let left = parseNot();
    if (!left) return null;
    while (peek()?.kind === "and") {
      pos++;
      const right = parseNot();
      if (!right) return null;
      left = { type: "and", left, right };
    }
    return left;
  }

  function parseOr(): AstNode | null {
    let left = parseAnd();
    if (!left) return null;
    while (peek()?.kind === "or") {
      pos++;
      const right = parseAnd();
      if (!right) return null;
      left = { type: "or", left, right };
    }
    return left;
  }

  const expr = parseOr();
  if (!expr || pos !== tokens.length) return null;
  return expr;
}

function unquote(s: string): string {
  const trimmed = s.trim();
  if (trimmed.length >= 2 && trimmed.startsWith('"') && trimmed.endsWith('"')) {
    return trimmed.slice(1, -1);
  }
  return trimmed;
}

function wildcardMatch(pattern: string, candidate: string): boolean {
  const p = pattern.toLowerCase();
  const c = candidate.toLowerCase();
  if (!p.includes("*")) return c === p;
  const escaped = p.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*");
  return new RegExp(`^${escaped}$`, "i").test(c);
}

function resolveRelativeDate(expr: string, today: string): string | null {
  const clean = unquote(expr).toLowerCase().trim();
  if (clean === "today") return today;
  if (clean === "tomorrow") return addDaysYmd(today, 1);
  if (clean === "yesterday") return addDaysYmd(today, -1);
  if (/^\d{4}-\d{2}-\d{2}$/.test(clean)) return clean;
  const inDays = /^(\d+)\s*days?$/.exec(clean);
  if (inDays) return addDaysYmd(today, Number(inDays[1]));
  const agoDays = /^(\d+)\s*days?\s+ago$/.exec(clean);
  if (agoDays) return addDaysYmd(today, -Number(agoDays[1]));
  return null;
}

export function queryUsesWorkspaceTerm(query: string): boolean {
  return /(?:^|[\s(&|!])workspace\s*:/i.test(query);
}

/**
 * Only for unsaved queries. Saved lists use GET /views/{id}/tasks, including
 * on servers where a query uses terms this local subset cannot interpret.
 * Respects OpenTodo's workspace rule: scoped to activeWorkspaceId unless query contains a `workspace:` term.
 */
export function evaluateFilterQuery(
  query: string,
  ctx: FilterEvalContext,
): Task[] {
  const trimmed = query.trim();
  const today = ctx.today ?? getLocalToday();
  const partitioner =
    ctx.partitioner ??
    new WorkspacePartitioner(ctx.workspaces, ctx.projects, ctx.tasks);
  const availability =
    ctx.availability ??
    computeTaskAvailability(ctx.tasks, ctx.projects, ctx.sections);

  const crossWorkspace = queryUsesWorkspaceTerm(trimmed);
  const baseTasks =
    crossWorkspace || ctx.activeWorkspaceId === ALL_WORKSPACES_ID
      ? ctx.tasks
      : partitioner.filterTasks(ctx.tasks, ctx.activeWorkspaceId);

  const liveTasks = baseTasks.filter((t) => !t.deleted_at);
  if (!trimmed) return liveTasks.filter((t) => !t.completed_at);

  const ast = parseFilterQuery(trimmed);
  if (!ast) return [];

  const projectById = new Map(ctx.projects.map((p) => [p.id, p]));
  const sectionById = new Map(ctx.sections.map((s) => [s.id, s]));
  const labelById = new Map(ctx.labels.map((l) => [l.id, l]));
  const workspaceById = new Map(ctx.workspaces.map((w) => [w.id, w]));

  const includesCompletedTerm = /\bcompleted\b/i.test(trimmed);

  function getProjectWithAncestors(
    projectId: string | null | undefined,
  ): Project[] {
    const chain: Project[] = [];
    let cur = projectId;
    const seen = new Set<string>();
    while (cur && !seen.has(cur)) {
      seen.add(cur);
      const p = projectById.get(cur);
      if (!p) break;
      chain.push(p);
      cur = p.parent_id;
    }
    return chain;
  }

  function matchTerm(task: Task, raw: string): boolean {
    const term = raw.trim();
    if (!term) return true;
    const lower = term.toLowerCase();

    // Priority p1..p4
    if (/^p[1-4]$/.test(lower)) {
      return (task.priority ?? 4) === Number(lower[1]);
    }

    // Label @name
    if (term.startsWith("@")) {
      const pattern = unquote(term.slice(1));
      const taskLabels = (task.labels ?? [])
        .map((id) => labelById.get(id))
        .filter((l): l is Label => Boolean(l));
      return taskLabels.some((l) => wildcardMatch(pattern, safeText(l.name)));
    }

    // Project with sub-projects ##name
    if (term.startsWith("##")) {
      const pattern = unquote(term.slice(2));
      const chain = getProjectWithAncestors(task.project_id);
      return chain.some((p) => wildcardMatch(pattern, safeText(p.name)));
    }

    // Project #name
    if (term.startsWith("#")) {
      const pattern = unquote(term.slice(1));
      const proj = task.project_id
        ? projectById.get(task.project_id)
        : undefined;
      return proj ? wildcardMatch(pattern, safeText(proj.name)) : false;
    }

    // Simple keywords
    switch (lower) {
      case "overdue":
        return isTaskOverdue(task, today);
      case "today":
        return !task.completed_at && task.due?.date === today;
      case "tomorrow":
        return !task.completed_at && task.due?.date === addDaysYmd(today, 1);
      case "no date":
        return !task.due?.date;
      case "no time":
        return !task.due?.time;
      case "no project":
        return !task.project_id;
      case "no labels":
        return !task.labels || task.labels.length === 0;
      case "no deadline":
        return !task.deadline;
      case "no start":
        return !task.start;
      case "no section":
        return !task.section_id;
      case "completed":
        return Boolean(task.completed_at);
      case "open":
        return !task.completed_at;
      case "subtask":
        return Boolean(task.parent_id);
      case "someday":
        return isTaskSomeday(task);
      case "deferred":
        return isTaskDeferred(task, today);
      case "morning":
        return task.day_part === "morning" && !task.evening;
      case "afternoon":
        return task.day_part === "afternoon" && !task.evening;
      case "evening":
        return Boolean(task.evening);
      case "blocked":
        return (
          availability.blockedByDepIds.has(task.id) ||
          availability.waitingInSequenceIds.has(task.id)
        );
      case "unblocked":
        return (
          !availability.blockedByDepIds.has(task.id) &&
          !availability.waitingInSequenceIds.has(task.id)
        );
      case "available":
        return isTaskAvailable(task, availability, today);
      case "habit":
        return Boolean(task.habit);
      case "recurring":
        return Boolean(task.recurrence);
      case "energy":
        return Boolean(task.energy);
      case "no energy":
        return !task.energy;
      case "notes":
        return Boolean(task.description?.trim());
      case "no notes":
        return !task.description?.trim();
      case "sector":
        return Boolean(task.sector);
      case "no sector":
        return !task.sector;
      case "carried":
        return isSectorCarriedOver(task.sector);
      case "billable":
        return Boolean(
          task.billable ||
          (task.project_id && projectById.get(task.project_id)?.billable),
        );
      case "assigned":
        return Boolean(task.assignee_id);
      case "unassigned":
        return !task.assignee_id;
      case "origin":
        return Boolean(task.origin?.kind);
      case "no origin":
        return !task.origin?.kind;
      default:
        break;
    }

    // Parameterized `key: value` terms
    const colonIdx = term.indexOf(":");
    if (colonIdx > 0) {
      const key = term.slice(0, colonIdx).trim().toLowerCase();
      const val = unquote(term.slice(colonIdx + 1));
      switch (key) {
        case "workspace": {
          const wsId = partitioner.getTaskWorkspaceId(task);
          const ws = workspaceById.get(wsId);
          return ws ? wildcardMatch(val, ws.name) || ws.id === val : false;
        }
        case "section": {
          const sec = task.section_id
            ? sectionById.get(task.section_id)
            : undefined;
          return sec ? wildcardMatch(val, safeText(sec.name)) : false;
        }
        case "energy":
          return (task.energy ?? "").toLowerCase() === val.toLowerCase();
        case "sector":
          return task.sector ? wildcardMatch(val, task.sector) : false;
        case "origin":
          return task.origin
            ? wildcardMatch(val, task.origin.kind) ||
                wildcardMatch(val, task.origin.provider ?? "")
            : false;
        case "search": {
          const needle = val.toLowerCase();
          return (
            safeText(task.title).toLowerCase().includes(needle) ||
            safeText(task.description).toLowerCase().includes(needle)
          );
        }
        case "notes":
          return safeText(task.description)
            .toLowerCase()
            .includes(val.toLowerCase());
        default:
          break;
      }
    }

    // Date comparison: (due|deadline|start) (before|after|<|<=|=|>=|>) <date>
    const dateCmp =
      /^(due|deadline|start)\s*(<=|>=|<|>|=|before|after)\s*(.+)$/i.exec(term);
    if (dateCmp) {
      const fieldName = dateCmp[1].toLowerCase();
      const op = dateCmp[2].toLowerCase();
      const target = resolveRelativeDate(dateCmp[3], today);
      if (!target) return false;
      const actual =
        fieldName === "due"
          ? task.due?.date
          : fieldName === "deadline"
            ? task.deadline
            : task.start && task.start !== "someday"
              ? task.start
              : null;
      if (!actual) return false;
      if (op === "<" || op === "before") return actual < target;
      if (op === "<=") return actual <= target;
      if (op === "=") return actual === target;
      if (op === ">=") return actual >= target;
      if (op === ">" || op === "after") return actual > target;
    }

    // Custom field `no <field>` or `<field> <op> <val>`
    const noField = /^no\s+(.+)$/i.exec(term);
    if (noField) {
      const fieldName = unquote(noField[1]).toLowerCase();
      const def = ctx.fields.find((f) => f.name.toLowerCase() === fieldName);
      if (def) {
        const v = task.fields?.[def.id];
        return v === undefined || v === null || v === "";
      }
    }

    const cfCmp = /^([a-zA-Z0-9 _-]+?)\s*(<=|>=|!=|<|>|=)\s*(.+)$/.exec(term);
    if (cfCmp) {
      const fieldName = cfCmp[1].trim().toLowerCase();
      const op = cfCmp[2];
      const rawVal = unquote(cfCmp[3]);
      const def = ctx.fields.find((f) => f.name.toLowerCase() === fieldName);
      if (def) {
        const v = task.fields?.[def.id];
        if (v === undefined || v === null) return false;
        if (def.type === "number") {
          const a = Number(v);
          const b = Number(rawVal);
          if (Number.isNaN(a) || Number.isNaN(b)) return false;
          if (op === "=") return a === b;
          if (op === "!=") return a !== b;
          if (op === "<") return a < b;
          if (op === "<=") return a <= b;
          if (op === ">") return a > b;
          if (op === ">=") return a >= b;
        }
        if (def.type === "checkbox") {
          const expected = rawVal.toLowerCase() === "true";
          return op === "!="
            ? Boolean(v) !== expected
            : Boolean(v) === expected;
        }
        const sv = String(v);
        if (op === "=") return wildcardMatch(rawVal, sv);
        if (op === "!=") return !wildcardMatch(rawVal, sv);
        if (op === "<") return sv < rawVal;
        if (op === "<=") return sv <= rawVal;
        if (op === ">") return sv > rawVal;
        if (op === ">=") return sv >= rawVal;
      }
    }

    // Fallback substring match on title/description
    const needle = unquote(term).toLowerCase();
    return (
      safeText(task.title).toLowerCase().includes(needle) ||
      safeText(task.description).toLowerCase().includes(needle)
    );
  }

  function evalNode(task: Task, node: AstNode): boolean {
    switch (node.type) {
      case "or":
        return evalNode(task, node.left) || evalNode(task, node.right);
      case "and":
        return evalNode(task, node.left) && evalNode(task, node.right);
      case "not":
        return !evalNode(task, node.operand);
      case "term":
        return matchTerm(task, node.raw);
    }
  }

  return liveTasks.filter((task) => {
    if (!includesCompletedTerm && task.completed_at) return false;
    return evalNode(task, ast);
  });
}
