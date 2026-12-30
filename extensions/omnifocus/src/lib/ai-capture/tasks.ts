import { tr } from "./locale";
export type Options = {
  language?: string;
  provider: string;
  baseUrl?: string;
  apiKey?: string;
  model?: string;
  source: string;
  lead: string;
  matching: string;
  planning: string;
  split: string;
  original: string;
  duplicates: string;
  rules?: string;
};
export type Item = { id: string; name: string };
export type Existing = {
  title: string;
  due: number | null;
  planned: number | null;
};
export type Snapshot = { projects: Item[]; tags: Item[]; existing: Existing[] };
export type Draft = {
  title: string;
  summary: string;
  extra: string;
  due: Date | null;
  planned: Date | null;
  defer: Date | null;
  auto: boolean;
  lead: string;
  at: Date | null;
  project: string;
  tags: string[];
  flagged: boolean;
  included: boolean;
  expanded: boolean;
  evidence: string;
  issues: string[];
};
export type NewTask = {
  title: string;
  note: string;
  due: number | null;
  planned: number | null;
  defer: number | null;
  project: string;
  tags: string[];
  flagged: boolean;
  remind: { offset: number } | { absolute: number } | null;
};
const pad = (v: number) => String(v).padStart(2, "0");
export function stamp(d: Date) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
export function localDate(value: unknown, hour: number): Date | null {
  if (typeof value !== "string") return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::00)?)?$/.exec(value.trim());
  if (!m) return null;
  const [y, mo, d, h, mi] = [+m[1], +m[2], +m[3], m[4] ? +m[4] : hour, m[5] ? +m[5] : 0];
  const dt = new Date(y, mo - 1, d, h, mi);
  return y >= 1900 &&
    dt.getFullYear() === y &&
    dt.getMonth() === mo - 1 &&
    dt.getDate() === d &&
    dt.getHours() === h &&
    dt.getMinutes() === mi
    ? dt
    : null;
}
export function schedule(now: Date, due: Date | null, defer: Date | null) {
  if (due && due <= now) return null;
  const next = new Date(now);
  next.setHours(now.getHours() + 1, 0, 0, 0);
  if (next.getHours() < 9) next.setHours(9);
  else if (next.getHours() >= 18) next.setHours(33);
  let plan = new Date(next);
  if (due) {
    const early = new Date(due);
    early.setDate(due.getDate() - 2);
    early.setHours(9, 0, 0, 0);
    if (early > now) plan = early;
    if (plan >= due) plan = new Date(Math.ceil(now.getTime() / 60000) * 60000);
  }
  if (defer && plan < defer) plan = new Date(defer);
  return due && plan > due ? null : plan;
}
export function alarm(d: Draft, now: Date): { label: string; value: NewTask["remind"] } {
  const omit = (label: string) => ({ label, value: null });
  if (d.lead === "none") return omit(tr("No Reminder", "不提醒"));
  const minutes = Number(d.lead);
  const basis = d.due || d.planned;
  if (d.lead !== "at" && !basis) return omit(tr("No date for a reminder", "缺少日期，不设提醒"));
  if (d.lead !== "at" && (!Number.isInteger(minutes) || minutes < 0 || minutes > 525600))
    return omit(tr("Invalid reminder interval", "提前量无效"));
  const when = d.lead === "at" ? d.at : new Date(basis!.getTime() - minutes * 60000);
  if (!when) return omit(tr("Choose a reminder time", "请选择提醒时间"));
  if (when <= now) return omit(tr("Skipped because the reminder time has passed", "提醒时间已过，跳过提醒"));
  const relative = d.lead !== "at" && !!d.due;
  return {
    label:
      stamp(when) +
      (relative ? tr(" · relative to deadline", " · 随截止时间调整") : tr(" · fixed time", " · 固定时间")),
    value: relative ? { offset: -minutes * 60 || 0 } : { absolute: when.getTime() },
  };
}
export function leadLabel(mins: number) {
  if (mins === 0) return tr("At Scheduled Time", "准时");
  const [n, unit, zh] =
    mins % 1440 === 0
      ? ([mins / 1440, "Day", "天"] as const)
      : mins % 60 === 0
        ? ([mins / 60, "Hour", "小时"] as const)
        : ([mins, "Minute", "分钟"] as const);
  return tr(`${n} ${unit}${n === 1 ? "" : "s"} Before`, `提前 ${n} ${zh}`);
}
export const clean = (x: unknown) => (typeof x === "string" ? x.trim() : "");
function picked(items: Item[], code: unknown, prefix: string) {
  const s = clean(code);
  if (!new RegExp("^" + prefix + "[1-9][0-9]*$").test(s)) return "";
  return items[Number(s.slice(1)) - 1]?.id || "";
}
const normalize = (s: string) =>
  s
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\p{P}\p{S}\s]/gu, "");
const localMatch = (items: Item[], source: string) =>
  items.filter((v) => normalize(v.name).length > 1 && normalize(source).includes(normalize(v.name)));
export function parseDrafts(raw: string, source: string, opts: Options, db: Snapshot, now: Date): Draft[] {
  let result;
  try {
    result = JSON.parse(
      raw
        .trim()
        .replace(/^```(?:json)?\s*/i, "")
        .replace(/\s*```$/, ""),
    );
  } catch {
    throw Error(
      tr("Invalid JSON response. Try again or switch models.", "模型没有返回有效的 JSON，请重新识别或更换模型。"),
    );
  }
  if (!Array.isArray(result?.tasks))
    throw Error(tr("The response is missing a task list. Try again.", "识别结果缺少任务列表，请重新识别。"));
  if (!result.tasks.length)
    throw Error(
      tr("No tasks found. Check the selection or clipboard.", "没有发现明确的待办事项。请检查选中的文字或剪贴板。"),
    );
  if (result.tasks.length > 60)
    throw Error(tr("More than 60 tasks found. Try smaller batches.", "超过 60 项，请分段识别。没有创建任务。"));
  if (opts.split === "no" && result.tasks.length > 1)
    throw Error(tr("The model returned multiple tasks. Try again.", "模型未合并多项任务，请重新识别。"));
  return result.tasks.map((t: Record<string, unknown>, idx: number) => {
    const title = clean(t?.title).replace(/[\r\n]+/g, " ");
    if (!title)
      throw Error(tr("Item ", "第 ") + (idx + 1) + tr(" is missing a title. Try again.", " 项缺少标题，请重新识别。"));
    const issues: string[] = [];
    const read = (key: string, label: string, hour: number) => {
      const value = t[key];
      if (value == null || value === "") return null;
      const dt = localDate(value, hour);
      if (!dt) issues.push(label + tr(" has an invalid format and was ignored.", "格式无效，已忽略"));
      else if (clean(value).length === 10)
        issues.push(label + tr(" has no time. Using ", "未指定时刻，按 ") + pad(hour) + ":00");
      return dt;
    };
    const due = read("due", tr("Deadline", "截止"), 17);
    const defer = read("defer", tr("Start", "推迟"), 9);
    const explicit = opts.planning === "none" ? null : read("planned", tr("Plan", "计划"), 9);
    const auto = !explicit && opts.planning === "auto";
    const planned = auto ? schedule(now, due, defer) : explicit;
    const at = read("remindAt", tr("Reminder", "提醒"), 9);
    let lead = opts.lead;
    if (at) lead = "at";
    else if (t.remindMinutes != null) {
      const minutes = t.remindMinutes;
      if (typeof minutes === "number" && Number.isInteger(minutes) && minutes >= 0 && minutes <= 525600)
        lead = String(minutes);
      else if (minutes === -1) lead = "none";
      else
        issues.push(
          tr("Using the default reminder because the instructions are unclear.", "无法解释提醒要求，使用默认规则"),
        );
    }
    let project = "",
      tags: string[] = [];
    if (opts.matching === "ai") {
      project = picked(db.projects, t.project, "P");
      if (t.project && !project) issues.push(tr("Project not found. Using the Inbox.", "项目未匹配，暂存收件箱"));
      if (Array.isArray(t.tags)) tags = [...new Set(t.tags.map((v) => picked(db.tags, v, "T")).filter(Boolean))];
    } else if (opts.matching === "local") {
      const text = title + " " + clean(t.summary) + (result.tasks.length === 1 ? " " + source : "");
      const matches = localMatch(db.projects, text);
      if (matches.length === 1) project = matches[0].id;
      tags = localMatch(db.tags, text).map((v) => v.id);
    }
    const basis = clean(t.evidence);
    const evidence = basis && source.includes(basis) ? basis : "";
    if ((due || explicit || defer || at) && !evidence)
      issues.push(tr("Check dates against the original text.", "模型未返回可核对的时间原句，请复核日期"));
    if (clean(t.uncertainty)) issues.push(clean(t.uncertainty).slice(0, 150));
    return {
      title,
      summary: clean(t.summary),
      extra: "",
      due,
      planned,
      defer,
      auto,
      at,
      lead,
      project,
      tags,
      flagged: t.flagged === true,
      included: true,
      expanded: result.tasks.length === 1,
      evidence,
      issues,
    };
  });
}
function similar(left: string, right: string) {
  const a = normalize(left),
    b = normalize(right);
  if (!a || !b) return false;
  if (a === b) return true;
  if (Math.min(a.length, b.length) < 4) return false;
  if (a.includes(b) || b.includes(a)) return Math.min(a.length, b.length) / Math.max(a.length, b.length) >= 0.55;
  const pairs = (s: string) => new Set(Array.from({ length: s.length - 1 }, (_, i) => s.slice(i, i + 2)));
  const x = pairs(a),
    y = pairs(b);
  return (2 * [...x].filter((k) => y.has(k)).length) / (x.size + y.size) >= 0.68;
}
export function findDuplicates(drafts: Draft[], existing: Existing[]) {
  const pool = existing.slice();
  return drafts.map((d) => {
    if (!d.included) return "";
    const date = d.due || d.planned;
    const i = pool.findIndex((other) => {
      const t = other.due ?? other.planned;
      return (
        (!date ||
          !t ||
          Math.abs(t - date.getTime()) <= 3 * 86400000 ||
          (!d.due && !other.due && normalize(d.title) === normalize(other.title))) &&
        similar(d.title, other.title)
      );
    });
    pool.push({
      title: d.title,
      due: d.due?.getTime() ?? null,
      planned: d.planned?.getTime() ?? null,
    });
    if (i < 0) return "";
    const hit = pool[i],
      time = hit.due ?? hit.planned;
    return (
      (i < existing.length ? tr("Unfinished", "未完成") : tr("In this batch", "本批次")) +
      tr(" “", "《") +
      hit.title +
      tr("”", "》") +
      (time ? " · " + stamp(new Date(time)) : "")
    );
  });
}
export function toNewTask(d: Draft, source: string, common: string, opts: Options, now: Date): NewTask {
  if (!d.title.trim()) throw Error(tr("Enter a task title.", "请填写任务标题。"));
  if (d.defer && d.due && d.defer > d.due)
    throw Error(tr("Defer date is after the deadline.", "推迟日期晚于截止时间。"));
  if (d.planned && d.due && d.planned > d.due)
    throw Error(tr("Planned date is after the deadline.", "计划日期晚于截止时间。"));
  if (d.planned && d.defer && d.planned < d.defer)
    throw Error(tr("Planned date is before the defer date.", "计划日期早于推迟日期。"));
  if (d.lead === "at" && !d.at) throw Error(tr("Enter a fixed reminder time.", "请填写固定提醒时间。"));
  const notes = [common.trim(), d.extra.trim()].filter(Boolean).join("\n");
  const note = [
    d.summary.trim() ? tr("Task details\n", "【任务要求】\n") + d.summary.trim() : "",
    notes ? tr("My notes\n", "【我的备注】\n") + notes : "",
    opts.original === "yes" ? tr("Original text\n", "【原始通知】\n") + source : "",
  ]
    .filter(Boolean)
    .join("\n\n");
  return {
    title: d.title.trim(),
    note,
    due: d.due?.getTime() ?? null,
    planned: d.planned?.getTime() ?? null,
    defer: d.defer?.getTime() ?? null,
    project: d.project,
    tags: d.tags,
    flagged: d.flagged,
    remind: alarm(d, now).value,
  };
}
