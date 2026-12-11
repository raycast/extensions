import {
  Action,
  ActionPanel,
  closeMainWindow,
  Color,
  Icon,
  Keyboard,
  List,
  popToRoot,
  showToast,
  Toast,
} from "@raycast/api";
import { DateTime } from "luxon";
import { useRef, useState } from "react";
import { TaskRoot } from "../../api/taskRoot";
import { dateToIso, DraftTask, ProjectContext, saveDrafts } from "../../api/ramble.service";
import { askForDrafts, canUseAI } from "../../api/rambleAI";
import { TaskSettings } from "../../api/taskSettings";
import { DraftTaskForm } from "./DraftTaskForm";
import { ANYTIME_SHORTCUT, nextMonday, relativeDay, SCHEDULE_SHORTCUT, scheduleItems, TODAY_SHORTCUT } from "./taskUi";

const day = (iso: string) => DateTime.fromISO(iso).toFormat("cccc, LLL d");

function accessories(d: DraftTask): List.Item.Accessory[] {
  const out: List.Item.Accessory[] = [];
  if (d.changes) out.push({ icon: Icon.Pencil, tooltip: `Corrected: ${d.changes}` });
  if (d.warnings.length)
    out.push({ icon: { source: Icon.Warning, tintColor: Color.Orange }, tooltip: d.warnings.join("\n") });
  if (d.when) out.push({ icon: Icon.Calendar, text: day(d.when), tooltip: "When" });
  if (d.due) out.push({ icon: { source: Icon.Flag, tintColor: Color.Red }, text: day(d.due), tooltip: "Deadline" });
  if (d.projectTitle) out.push({ tag: { value: d.projectTitle, color: Color.Blue } });
  else if (d.suggestedProjectTitle)
    out.push({
      tag: { value: `Inbox (${d.suggestedProjectTitle}?)`, color: Color.Orange },
      tooltip: `AI guessed ${d.suggestedProjectTitle}. Use Suggested Project to accept.`,
    });
  else out.push({ tag: { value: "Inbox", color: Color.SecondaryText } });
  return out;
}

/** Holding screen: review, edit, revise by instruction, then save. Nothing touches the tasks folder until a save action. */
export function RambleReview(props: {
  initialDrafts: DraftTask[];
  root: TaskRoot;
  settings: TaskSettings;
  projects: ProjectContext[];
}) {
  const { root, settings, projects } = props;
  const [drafts, setDraftsState] = useState<DraftTask[]>(props.initialDrafts);
  const [history, setHistory] = useState<DraftTask[][]>([]);
  const [instruction, setInstruction] = useState("");
  const [busy, setBusyState] = useState(false);
  const aiAvailable = canUseAI();
  // Refs so actions from a pushed form, or after an await, see the latest drafts and busy state.
  const draftsRef = useRef(drafts);
  const busyRef = useRef(false);

  function setDrafts(next: DraftTask[]) {
    draftsRef.current = next;
    setDraftsState(next);
  }

  function setBusy(value: boolean) {
    busyRef.current = value;
    setBusyState(value);
  }

  /** False (after a toast) while a save or AI change runs; its result would replace edits made meanwhile. */
  function canEdit(): boolean {
    if (!busyRef.current) return true;
    showToast({ style: Toast.Style.Failure, title: "Wait for the current change to finish" });
    return false;
  }

  function record(next: DraftTask[]) {
    const current = draftsRef.current;
    setHistory((h) => [...h, current]);
    setDrafts(next);
  }

  function commit(update: (current: DraftTask[]) => DraftTask[]): boolean {
    if (!canEdit()) return false;
    record(update(draftsRef.current));
    return true;
  }

  function replace(d: DraftTask): boolean {
    return commit((all) => (all.some((x) => x.id === d.id) ? all.map((x) => (x.id === d.id ? d : x)) : [...all, d]));
  }

  function setProject(d: DraftTask, path?: string) {
    const p = projects.find((x) => x.relativePath === path);
    replace({
      ...d,
      projectPath: p?.relativePath,
      projectTitle: p?.title,
      suggestedProjectPath: undefined,
      suggestedProjectTitle: undefined,
    });
  }

  function setDate(d: DraftTask, field: "when" | "due", date: Date | null) {
    replace({ ...d, [field]: dateToIso(date) });
  }

  function undo() {
    const prev = history[history.length - 1];
    if (!prev || !canEdit()) return;
    setHistory(history.slice(0, -1));
    setDrafts(prev);
  }

  async function revise() {
    const text = instruction.trim();
    if (!text || busyRef.current) return;
    setBusy(true);
    const toast = await showToast({ style: Toast.Style.Animated, title: "Applying change" });
    try {
      const result = await askForDrafts(text, projects, draftsRef.current);
      if (!result.ok) throw new Error("AI response unreadable; nothing changed");
      record(result.tasks);
      setInstruction("");
      toast.style = Toast.Style.Success;
      toast.title = `${result.tasks.length} task${result.tasks.length === 1 ? "" : "s"}`;
      toast.message = "Cmd+Z to undo";
    } catch (error) {
      toast.style = Toast.Style.Failure;
      toast.title = "Couldn't apply change";
      toast.message = error instanceof Error ? error.message : String(error);
    } finally {
      setBusy(false);
    }
  }

  async function save(toSave: DraftTask[]) {
    if (!toSave.length || busyRef.current) return;
    setBusy(true);
    const toast = await showToast({ style: Toast.Style.Animated, title: "Saving" });
    const result = await saveDrafts(toSave, {
      rootPath: root.path,
      inboxNotePath: settings.inboxNotePath,
      heading: settings.heading,
      position: settings.position,
      creationDate: settings.creationDate,
    });
    const saved = new Set(result.savedIds);
    const remaining = draftsRef.current.filter((d) => !saved.has(d.id));
    // Saved drafts can't be undone back into the list without duplicating them.
    setHistory([]);
    setDrafts(remaining);
    setBusy(false);
    if (result.error) {
      toast.style = Toast.Style.Failure;
      toast.title = `Saved ${saved.size}, failed on "${result.error.draft.title}"`;
      toast.message = result.error.message;
      return;
    }
    toast.style = Toast.Style.Success;
    toast.title = `Added ${saved.size} task${saved.size === 1 ? "" : "s"}`;
    if (remaining.length === 0) {
      await popToRoot();
      await closeMainWindow();
    }
  }

  const applyAction = instruction.trim() ? <Action title="Apply Change" icon={Icon.Wand} onAction={revise} /> : null;
  const editAction = (d: DraftTask) => (
    <Action.Push
      title="Edit Task"
      icon={Icon.Pencil}
      shortcut={Keyboard.Shortcut.Common.Edit}
      target={<DraftTaskForm draft={d} projects={projects} onSubmit={replace} />}
    />
  );
  const addAction = (
    <Action.Push
      title="Add Task"
      icon={Icon.Plus}
      shortcut={Keyboard.Shortcut.Common.New}
      target={<DraftTaskForm projects={projects} onSubmit={replace} />}
    />
  );
  const undoAction = history.length ? (
    <Action
      title="Undo"
      icon={Icon.Undo}
      shortcut={{ macOS: { modifiers: ["cmd"], key: "z" }, Windows: { modifiers: ["ctrl"], key: "z" } }}
      onAction={undo}
    />
  ) : null;

  return (
    <List
      isLoading={busy}
      filtering={false}
      searchText={instruction}
      onSearchTextChange={setInstruction}
      navigationTitle={`Review ${drafts.length} Task${drafts.length === 1 ? "" : "s"}`}
      searchBarPlaceholder={
        aiAvailable ? "Describe a change, e.g. move the second one to Friday" : "Review tasks, then save"
      }
    >
      <List.EmptyView
        icon={Icon.CheckCircle}
        title={history.length ? "No tasks left" : "No tasks"}
        description={history.length ? "Cmd+Z to undo, or describe tasks to add" : "Describe tasks to add"}
        actions={
          <ActionPanel>
            {applyAction}
            {addAction}
            {undoAction}
          </ActionPanel>
        }
      />
      {drafts.map((d) => (
        <List.Item
          key={d.id}
          icon={d.suggestedProjectTitle ? { source: Icon.QuestionMarkCircle, tintColor: Color.Orange } : Icon.Circle}
          title={d.title}
          subtitle={d.notes?.split("\n")[0]}
          accessories={accessories(d)}
          actions={
            <ActionPanel>
              <ActionPanel.Section>
                {/* Enter applies a typed change or edits the task; saving is always the second action, Cmd+Enter. */}
                {applyAction ?? editAction(d)}
                <Action
                  title={`Save ${drafts.length === 1 ? "Task" : `All ${drafts.length} Tasks`}`}
                  icon={Icon.Checkmark}
                  onAction={() => save(drafts)}
                />
                {applyAction ? editAction(d) : null}
                {d.suggestedProjectPath ? (
                  <Action
                    title={`Use ${d.suggestedProjectTitle}`}
                    icon={Icon.List}
                    shortcut={{
                      macOS: { modifiers: ["cmd", "shift"], key: "p" },
                      Windows: { modifiers: ["ctrl", "shift"], key: "p" },
                    }}
                    onAction={() => setProject(d, d.suggestedProjectPath)}
                  />
                ) : null}
                <ActionPanel.Submenu
                  title="Move to Project"
                  icon={Icon.ArrowRight}
                  shortcut={{ macOS: { modifiers: ["cmd"], key: "m" }, Windows: { modifiers: ["ctrl"], key: "m" } }}
                >
                  <Action title="Inbox" icon={Icon.Tray} onAction={() => setProject(d, undefined)} />
                  {projects.map((p) => (
                    <Action
                      key={p.relativePath}
                      title={p.title}
                      icon={Icon.List}
                      onAction={() => setProject(d, p.relativePath)}
                    />
                  ))}
                </ActionPanel.Submenu>
              </ActionPanel.Section>
              <ActionPanel.Section>
                <ActionPanel.Submenu title="Schedule" icon={Icon.Calendar} shortcut={SCHEDULE_SHORTCUT}>
                  <Action
                    {...scheduleItems.today}
                    shortcut={TODAY_SHORTCUT}
                    onAction={() => setDate(d, "when", relativeDay(0))}
                  />
                  <Action {...scheduleItems.tomorrow} onAction={() => setDate(d, "when", relativeDay(1))} />
                  <Action {...scheduleItems.nextWeek} onAction={() => setDate(d, "when", nextMonday())} />
                  <Action.PickDate
                    title="Date…"
                    type={Action.PickDate.Type.Date}
                    onChange={(date) => date && setDate(d, "when", date)}
                  />
                  <Action
                    {...scheduleItems.anytime}
                    shortcut={ANYTIME_SHORTCUT}
                    onAction={() => setDate(d, "when", null)}
                  />
                </ActionPanel.Submenu>
                <Action.PickDate
                  title="Set Deadline"
                  type={Action.PickDate.Type.Date}
                  icon={Icon.Flag}
                  shortcut={{
                    macOS: { modifiers: ["cmd", "shift"], key: "d" },
                    Windows: { modifiers: ["ctrl", "shift"], key: "d" },
                  }}
                  onChange={(date) => setDate(d, "due", date)}
                />
                {d.due ? (
                  <Action title="Remove Deadline" icon={Icon.XMarkCircle} onAction={() => setDate(d, "due", null)} />
                ) : null}
              </ActionPanel.Section>
              <ActionPanel.Section>
                {drafts.length > 1 ? (
                  <Action
                    title="Save This Task"
                    icon={Icon.SaveDocument}
                    shortcut={{
                      macOS: { modifiers: ["cmd", "shift"], key: "return" },
                      Windows: { modifiers: ["ctrl", "shift"], key: "return" },
                    }}
                    onAction={() => save([d])}
                  />
                ) : null}
                {addAction}
                {undoAction}
                <Action
                  title="Remove Task"
                  icon={Icon.Trash}
                  style={Action.Style.Destructive}
                  shortcut={Keyboard.Shortcut.Common.Remove}
                  onAction={() => commit((all) => all.filter((x) => x.id !== d.id))}
                />
              </ActionPanel.Section>
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
