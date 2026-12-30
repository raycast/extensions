import { ValidateRequirements } from "./lib/components/with-requirements";
import { tr, setLanguage } from "./lib/ai-capture/locale";
import {
  Action,
  ActionPanel,
  AI,
  Clipboard,
  Detail,
  Form,
  Icon,
  LocalStorage,
  PopToRootType,
  Toast,
  confirmAlert,
  environment,
  getPreferenceValues,
  getSelectedText,
  openCommandPreferences,
  showHUD,
  showToast,
} from "@raycast/api";
import { Fragment, useEffect, useRef, useState } from "react";
import { customEndpoint, customAI, makePrompt, readSource, type Source } from "./lib/ai-capture/extract";
import {
  alarm,
  findDuplicates,
  leadLabel,
  parseDrafts,
  schedule,
  stamp,
  toNewTask,
  type Draft,
  type Options,
  type Snapshot,
} from "./lib/ai-capture/tasks";
import { runOmni, type Receipt } from "./lib/ai-capture/omni";

type Preview = {
  source: Source;
  db: Snapshot;
  drafts: Draft[];
  now: Date;
  opts: Options;
};
const settings = () => (
  <Action
    title={tr("Open Preferences", "扩展设置")}
    icon={Icon.Gear}
    onAction={openCommandPreferences}
    shortcut={{ modifiers: ["cmd", "shift"], key: "," }}
  />
);
const errorText = (e: unknown) =>
  e instanceof Error ? e.message : tr("Something went wrong. Please try again.", "操作失败，请重新尝试。");
const database = (opts: Options) =>
  runOmni<Snapshot>(environment.assetsPath, {
    action: "snapshot",
    duplicates: opts.duplicates === "yes",
  });

// A provider switch or broader data access needs a fresh choice. Store no source text.
async function confirmProvider(opts: Options) {
  const provider = opts.provider === "custom" ? new URL(customEndpoint(opts.baseUrl)).origin : "Raycast AI";
  const matching = opts.matching === "ai";
  const key = "capture-consent";
  const scope = JSON.stringify([provider, matching, opts.source]);
  if ((await LocalStorage.getItem<string>(key)) === scope) return;
  const details = [
    opts.source === "prefer"
      ? tr("If no selection is available, the clipboard will be used.", "无法读取选区时使用剪贴板。")
      : "",
    tr(
      "The provider receives the source text, time zone, current time and extraction rules.",
      "所选服务会收到原文、时区、当前时间与识别规则。",
    ),
    matching ? tr("AI matching also shares active project and tag names.", "AI 匹配还会发送可用项目与标签名。") : "",
    tr("You can change this in preferences.", "可在设置中更改。"),
  ]
    .filter(Boolean)
    .join(" ");
  if (
    !(await confirmAlert({
      title: tr("Send task details to " + provider + "?", "允许将任务信息发送给 " + provider + " 吗？"),
      message: details,
      primaryAction: { title: tr("Allow and Continue", "允许并继续") },
      dismissAction: { title: tr("Cancel", "取消") },
    }))
  ) {
    throw Error(
      tr(
        "Nothing was sent. You can change provider and matching preferences.",
        "未发送任何内容，可先调整识别服务和匹配设置。",
      ),
    );
  }
  await LocalStorage.setItem(key, scope);
}

setLanguage(getPreferenceValues<Options>().language);
export default function Command() {
  return (
    <ValidateRequirements>
      <Capture />
    </ValidateRequirements>
  );
}

function Capture() {
  const [round, setRound] = useState(0);
  const [result, setResult] = useState<Preview>();
  const [problem, setProblem] = useState("");
  const [status, setStatus] = useState(tr("Reading text", "读取文字"));
  const frozen = useRef<Source | null>(null);
  useEffect(() => {
    const opts = getPreferenceValues<Options>();
    const stop = new AbortController();
    let active = true;
    async function prepare() {
      setProblem("");
      const source = frozen.current ?? (await readSource(opts.source, getSelectedText, () => Clipboard.readText()));
      if (!active) return;
      frozen.current = source;
      if (opts.provider !== "custom" && !environment.canAccess(AI))
        throw Error(
          tr(
            "Raycast AI is unavailable. Check your Pro access or choose a custom API in preferences.",
            "Raycast AI 当前不可用。请检查 Pro 权限，或在扩展设置中选择自定义 API。",
          ),
        );
      await confirmProvider(opts);
      if (!active) return;
      setStatus(tr("Reading OmniFocus projects and tags", "读取 OmniFocus 项目和标签"));
      const db = await database(opts);
      if (!active) return;
      const now = new Date();
      const prompt = makePrompt(source.text, db, opts, now);
      setStatus(
        `${source.from} · ${opts.provider === "custom" ? tr("Custom API", "自定义 API") : "Raycast AI"} · ${tr("Extracting tasks", "正在识别任务")}`,
      );
      const timeout = setTimeout(() => stop.abort(), 90000);
      let raw: string;
      try {
        raw =
          opts.provider === "custom"
            ? await customAI(prompt, opts, stop.signal)
            : await AI.ask(prompt, {
                creativity: "none",
                signal: stop.signal,
              }).catch(() => {
                throw Error(
                  tr(
                    "Raycast AI request failed. Check your connection, access and credits.",
                    "Raycast AI 请求失败，请检查网络、AI 权限或可用额度。",
                  ),
                );
              });
      } finally {
        clearTimeout(timeout);
      }
      if (!active) return;
      const drafts = parseDrafts(raw, source.text, opts, db, now);
      setResult({ source, db, drafts, now, opts });
    }
    void prepare().catch((e) => {
      if (active)
        setProblem(
          stop.signal.aborted ? tr("The request timed out. Please try again.", "识别超时，请重新尝试。") : errorText(e),
        );
    });
    return () => {
      active = false;
      stop.abort();
    };
  }, [round]);
  if (result) return <Review {...result} />;
  if (problem)
    return (
      <Detail
        navigationTitle="OmniFocus AI Capture"
        markdown={tr("## No tasks created\n\n", "## 暂未创建任务\n\n") + problem}
        actions={
          <ActionPanel>
            <Action
              title={tr("Try Again", "重新识别")}
              icon={Icon.ArrowClockwise}
              onAction={() => setRound((n) => n + 1)}
            />
            {settings()}
          </ActionPanel>
        }
      />
    );
  return (
    <Detail
      navigationTitle="OmniFocus AI Capture"
      isLoading
      markdown={
        "## " + status + tr("\n\nReview before saving. Press Esc to cancel.", "\n\n确认后才会创建任务。按 Esc 取消。")
      }
      actions={<ActionPanel>{settings()}</ActionPanel>}
    />
  );
}

function Review({ source, db, drafts, now, opts }: Preview) {
  const [items, setItems] = useState(drafts);
  const [common, setCommon] = useState("");
  const [viewOriginal, setViewOriginal] = useState(false);
  const [busy, setBusy] = useState(false);
  const [halt, setHalt] = useState("");
  const locked = useRef(false);
  const many = items.length > 1;
  const count = items.filter((t) => t.included).length;
  const duplicates = opts.duplicates === "yes" ? findDuplicates(items, db.existing) : [];
  function change(index: number, fields: Partial<Draft>) {
    if (locked.current) return;
    setItems((prev) =>
      prev.map((item, i) => {
        if (i !== index) return item;
        const next = { ...item, ...fields };
        if (next.auto && ("due" in fields || "defer" in fields || "auto" in fields))
          next.planned = schedule(now, next.due, next.defer);
        return next;
      }),
    );
  }
  async function submit() {
    if (locked.current) return false;
    locked.current = true;
    setBusy(true);
    let issued = false;
    try {
      const selected = items.filter((t) => t.included);
      if (!selected.length) throw Error(tr("Select at least one task.", "请至少勾选一项任务。"));
      const current = new Date();
      const tasks = selected.map((d, i) => {
        try {
          return toNewTask(d, source.text, common, opts, current);
        } catch (e) {
          throw Error(tr("Item ", "第 ") + (i + 1) + tr(" · ", " 个选中项：") + errorText(e));
        }
      });
      if (opts.duplicates === "yes") {
        const fresh = await database(opts);
        const warnings = findDuplicates(selected, fresh.existing).flatMap((hit, i) =>
          hit ? [selected[i].title + " → " + hit] : [],
        );
        if (
          warnings.length &&
          !(await confirmAlert({
            title: tr(
              `Possible duplicates (${warnings.length}). Add anyway?`,
              `${warnings.length} 项可能重复，仍要添加吗？`,
            ),
            message:
              warnings.slice(0, 5).join("\n") +
              (warnings.length > 5 ? tr("\nCheck the preview for other matches.", "\n其余请在预览中核对。") : ""),
            primaryAction: { title: tr("Add Anyway", "仍然添加") },
            dismissAction: { title: tr("Review Tasks", "返回核对") },
          }))
        )
          return false;
      }
      issued = true;
      const receipt = await runOmni<Receipt>(environment.assetsPath, {
        action: "create",
        tasks,
      });
      if (receipt.error) {
        issued = false;
        throw Error(
          receipt.error === "catalog"
            ? tr("Project or tag changed. Select again or retry.", "项目或标签已变化，请重新选择或识别。")
            : tr("Check the title and reminder.", "请核对标题和提醒。"),
        );
      }
      if (receipt.issue || receipt.created.length !== tasks.length) {
        const n = receipt.created.length;
        const stages: Record<string, string> = {
          create: tr("New task", "新建任务"),
          note: tr("Notes", "备注"),
          dates: tr("Dates", "日期"),
          tags: tr("Flag and tags", "标记和标签"),
          reminder: tr("Reminder", "提醒"),
          verify: tr("Verification", "回读核验"),
        };
        setHalt(
          tr("Created ", "已新建 ") +
            n +
            " / " +
            tasks.length +
            tr(" tasks. ", " 项。") +
            (receipt.partial ? tr("The last task may be incomplete. ", "最后一项可能不完整。") : "") +
            tr("Check “", "请在 OmniFocus 检查「") +
            (stages[receipt.issue ?? ""] || tr("Task count", "任务数量")) +
            tr("” in OmniFocus. Remaining tasks were skipped.", "」，其余未继续写入。"),
        );
        return false;
      }
      await showHUD(tr("Added ", "已添加 ") + receipt.created.length + tr(" to OmniFocus", " 项到 OmniFocus"), {
        clearRootSearch: true,
        popToRootType: PopToRootType.Immediate,
      });
      return true;
    } catch (e) {
      if (issued)
        setHalt(
          tr(
            "Could not verify the result. Check OmniFocus before retrying.",
            "未能完整核实写入结果，请先检查 OmniFocus，避免重复添加。",
          ),
        );
      else
        await showToast({
          style: Toast.Style.Failure,
          title: tr("No Tasks Added", "尚未添加"),
          message: errorText(e),
        });
      return false;
    } finally {
      if (!issued) {
        locked.current = false;
        setBusy(false);
      }
    }
  }
  if (halt)
    return (
      <Detail
        navigationTitle={tr("Check OmniFocus", "请检查 OmniFocus")}
        markdown={tr("## Saving stopped\n\n", "## 写入已暂停\n\n") + halt}
        actions={
          <ActionPanel>
            <Action.Open title={tr("Open OmniFocus", "打开 OmniFocus")} target="/Applications/OmniFocus.app" />
          </ActionPanel>
        }
      />
    );
  return (
    <Form
      enableDrafts={false}
      isLoading={busy}
      navigationTitle={`${source.from}   ·   ${count}/${items.length}   ·   ${opts.provider === "custom" ? tr("Custom API", "自定义 API") : "Raycast AI"}`}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title={
              busy
                ? tr("Saving…", "正在核对与写入…")
                : tr(`Add to OmniFocus (${count})`, `添加 ${count} 项到 OmniFocus`)
            }
            icon={Icon.CheckCircle}
            shortcut={{ modifiers: ["cmd"], key: "return" }}
            onSubmit={submit}
          />
          {many && (
            <Action
              title={tr("Expand or Collapse All", "全部展开或收起")}
              icon={Icon.List}
              shortcut={{ modifiers: ["cmd", "shift"], key: "e" }}
              onAction={() =>
                setItems((prev) =>
                  prev.map((x) => ({
                    ...x,
                    expanded: !prev.every((v) => v.expanded),
                  })),
                )
              }
            />
          )}
          {settings()}
        </ActionPanel>
      }
    >
      {many && (
        <Form.TextField
          id="common"
          title={tr("Shared Note", "共同备注")}
          autoFocus
          placeholder={tr("Optional note for every selected task", "可留空，添加到每个勾选的任务")}
          value={common}
          onChange={setCommon}
        />
      )}
      {items.map((d, i) => {
        const update = (fields: Partial<Draft>) => change(i, fields);
        const id = (s: string) => i + "-" + s;
        const project = db.projects.find((v) => v.id === d.project)?.name || tr("Inbox", "收件箱");
        const remind = alarm(d, now);
        const meta = [
          d.due ? tr("Due ", "截止 ") + stamp(d.due) : tr("No deadline", "无截止日期"),
          d.planned
            ? (d.auto ? tr("Auto plan ", "自动计划 ") : tr("Planned ", "计划 ")) + stamp(d.planned)
            : tr("No planned date", "无计划日期"),
          project,
        ].join("   ·   ");
        const choices = [
          ...new Set(["2880", "1440", "720", "180", "60", "30", "15", "0", d.lead].filter((v) => /^\d+$/.test(v))),
        ];
        return (
          <Fragment key={i}>
            {many && <Form.Separator />}
            {many && (
              <Form.Checkbox
                id={id("include")}
                title={tr("Task ", "任务 ") + (i + 1)}
                label={d.title}
                value={d.included}
                onChange={(included) => update({ included })}
              />
            )}
            {!many && (
              <Form.TextField
                id={id("title")}
                title={tr("Title", "任务标题")}
                value={d.title}
                onChange={(title) => update({ title })}
              />
            )}
            {!many && (
              <Form.TextField
                id={id("extra")}
                title={tr("Note", "补充备注")}
                autoFocus
                placeholder={tr("Optional · Press ⌘ ↩ to save", "可留空，按 ⌘ ↩ 确认添加")}
                value={d.extra}
                onChange={(extra) => update({ extra })}
              />
            )}
            {d.included && (
              <Form.Description title={many ? tr("Schedule", "安排") : tr("Preview", "任务预览")} text={meta} />
            )}
            {d.included && duplicates[i] && (
              <Form.Description title={tr("⚠︎ Possible Duplicate", "⚠︎ 可能重复")} text={duplicates[i]} />
            )}
            {d.included && d.due && d.due <= now && (
              <Form.Description
                title={tr("⚠︎ Check Date", "⚠︎ 请核对")}
                text={tr("The deadline has passed", "截止时间已经过去")}
              />
            )}
            {d.included && d.issues.length > 0 && (
              <Form.Description title={tr("Review", "时间与匹配")} text={d.issues.join(" · ")} />
            )}
            {d.included && <Form.Description title={tr("Reminder", "提醒")} text={remind.label} />}
            {many && d.included && (
              <Form.Checkbox
                id={id("expand")}
                label={tr("Edit this task", "编辑这项任务")}
                value={d.expanded}
                onChange={(expanded) => update({ expanded })}
              />
            )}
            {d.included && d.expanded && (
              <>
                {many && (
                  <Form.TextField
                    id={id("title")}
                    title={tr("Title", "任务标题")}
                    value={d.title}
                    onChange={(title) => update({ title })}
                  />
                )}
                {many && (
                  <Form.TextField
                    id={id("extra")}
                    title={tr("Task Note", "单项备注")}
                    placeholder={tr("Optional", "选填")}
                    value={d.extra}
                    onChange={(extra) => update({ extra })}
                  />
                )}
                {d.evidence && <Form.Description title={tr("Source", "时间原句")} text={d.evidence} />}
                <Form.DatePicker
                  id={id("due")}
                  title={tr("Due", "截止时间")}
                  value={d.due}
                  onChange={(due) => update({ due })}
                />
                <Form.DatePicker
                  id={id("planned")}
                  title={d.auto ? tr("Planned · Auto", "计划 · 自动") : tr("Planned", "计划日期")}
                  value={d.planned}
                  onChange={(planned) => update({ planned, auto: false })}
                />
                <Form.DatePicker
                  id={id("defer")}
                  title={tr("Defer Until", "推迟至")}
                  value={d.defer}
                  onChange={(defer) => update({ defer })}
                />
                <Form.Dropdown
                  id={id("lead")}
                  title={tr("Notify", "提醒方式")}
                  value={d.lead}
                  onChange={(lead) => update({ lead })}
                >
                  <Form.Dropdown.Item title={tr("No Reminder", "不提醒")} value="none" />
                  {choices.map((v) => (
                    <Form.Dropdown.Item title={leadLabel(+v)} value={v} key={v} />
                  ))}
                  <Form.Dropdown.Item title={tr("Specific Time", "指定时间")} value="at" />
                </Form.Dropdown>
                {d.lead === "at" && (
                  <Form.DatePicker
                    id={id("at")}
                    title={tr("Reminder Time", "提醒时间")}
                    value={d.at}
                    onChange={(at) => update({ at })}
                  />
                )}
                <Form.Dropdown
                  id={id("project")}
                  title={tr("Project", "项目")}
                  value={d.project || "inbox"}
                  onChange={(project) => update({ project: project === "inbox" ? "" : project })}
                >
                  <Form.Dropdown.Item title={tr("Inbox", "收件箱")} value="inbox" icon={Icon.Tray} />
                  {db.projects.map((p) => (
                    <Form.Dropdown.Item key={p.id} title={p.name} value={p.id} />
                  ))}
                </Form.Dropdown>
                <Form.TagPicker
                  id={id("tags")}
                  title={tr("Tags", "标签")}
                  value={d.tags}
                  onChange={(tags) => update({ tags })}
                >
                  {db.tags.map((t) => (
                    <Form.TagPicker.Item key={t.id} title={t.name} value={t.id} />
                  ))}
                </Form.TagPicker>
                <Form.Checkbox
                  id={id("flag")}
                  label={tr("Flag this task", "标记为重要")}
                  value={d.flagged}
                  onChange={(flagged) => update({ flagged })}
                />
                <Form.TextArea
                  id={id("summary")}
                  title={tr("Details", "任务说明")}
                  value={d.summary}
                  onChange={(summary) => update({ summary })}
                />
              </>
            )}
          </Fragment>
        );
      })}
      <Form.Separator />
      <Form.Checkbox
        id="viewOriginal"
        title={tr("Source Text", "原始通知")}
        label={
          opts.original === "yes"
            ? tr("Show original · Included in every task", "展开查看 · 每项均保留完整原文")
            : tr("Show original · Excluded from notes", "展开查看 · 当前设置不保留原文")
        }
        value={viewOriginal}
        onChange={setViewOriginal}
      />
      {viewOriginal && <Form.Description title={source.from} text={source.text} />}
    </Form>
  );
}
