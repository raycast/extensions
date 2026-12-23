import {
  Action,
  ActionPanel,
  Color,
  Icon,
  Keyboard,
  List,
  Toast,
  clearSearchBar,
  getPreferenceValues,
  open,
  openExtensionPreferences,
  showToast,
  useNavigation,
} from "@raycast/api";
import { useEffect, useRef, useState, useMemo } from "react";
import { basename } from "node:path";
import { createHash } from "node:crypto";
import {
  checkedPath,
  defaults,
  descriptionView,
  EditError,
  filterSummary,
  literal,
  localDate,
  pageSize,
  pageForChange,
  paginate,
  periods,
  priorities,
  results,
  saveTask,
  startSession,
  vaultRoot,
  type Edit,
  type Filters,
  type Period,
  type Row,
  type Snapshot,
  type Task,
} from "./core/index.ts";
import { EditForm, FilterForm } from "./forms";
import { writable } from "./access";
import { loadView, saveView } from "./view";

function useVault(folder: string) {
  const [snapshot, setSnapshot] = useState<Snapshot>();
  const [today, setToday] = useState(localDate);
  const session = useRef<ReturnType<typeof startSession> | null>(null);
  useEffect(() => {
    const current = startSession(folder, setSnapshot);
    session.current = current;
    const timer = setInterval(() => setToday(localDate()), 10000);
    return () => {
      clearInterval(timer);
      current.close();
      session.current = null;
    };
  }, [folder]);
  return { snapshot, today, session };
}

function accessories(row: Row): List.Item.Accessory[] {
  const items: List.Item.Accessory[] = [];
  if (row.task.unsafe)
    items.push({
      icon: row.task.raw.includes("🔁") ? Icon.Repeat : Icon.Document,
      text: row.task.raw.includes("🔁") ? "Recurring" : "Obsidian",
      tooltip: "Edit this task in Obsidian",
    });
  if (row.task.priority !== 3)
    items.push({ text: priorities[row.task.priority], tooltip: "Priority" });
  const date = row.date
    ? `${row.overdue ? "Overdue" : row.label} · ${row.date}`
    : "No date";
  if (row.overdue) items.push({ tag: { value: date, color: Color.Red } });
  else items.push({ text: date });
  return items;
}
const statusIcons = {
  TODO: "open.png",
  IN_PROGRESS: "in-progress.png",
  DONE: "completed.png",
  CANCELLED: "canceled.png",
  NON_TASK: "open.png",
};

function taskDetail(row: Row, description: string, summary: string) {
  const { task } = row;
  const date = row.date
    ? `${row.overdue ? "Overdue" : row.label} · ${row.date}`
    : "No date";
  const status = task.status === "IN_PROGRESS" ? "In progress" : row.state;
  return [
    description || "Untitled task",
    "---",
    `**${date}**`,
    `${status} · ${priorities[task.priority]} priority`,
    task.unsafe &&
      (task.raw.includes("🔁")
        ? "Recurring · Edit in Obsidian"
        : "Edit in Obsidian"),
    `**Note** · ${literal(task.path)} · Line ${task.line + 1}`,
    summary,
  ]
    .filter(Boolean)
    .join("\n\n");
}

type Preferences = { vault: string; keyboard?: "space" | "edit" | "toggle" };
type ReturnState = {
  vault: string;
  filters: Filters;
  query: string;
  page: number;
  selection?: string;
  loaded?: boolean;
  saved?: boolean;
  details?: boolean;
};
// Keep transient list state scoped to the current command invocation.
const navigation = new WeakMap<object, ReturnState>();
const ids = new WeakMap<Task, string>();
function rowId(task: Task) {
  const known = ids.get(task);
  if (known) return known;
  const hash = (parts: unknown[]) =>
    createHash("sha256").update(JSON.stringify(parts)).digest("hex");
  const content = hash([task.path, task.raw]);
  const id = content + hash([content, task.line]);
  ids.set(task, id);
  return id;
}
function locate(rows: Row[], selection?: string) {
  if (!selection) return -1;
  // Match the exact occurrence first. A line may have shifted after a save;
  // only follow it without a line number when its content is unique.
  const content = selection.slice(0, 64);
  let candidate = -1;
  for (const [index, row] of rows.entries()) {
    const id = rowId(row.task);
    if (id === selection) return index;
    if (id.startsWith(content)) candidate = candidate === -1 ? index : -2;
  }
  return candidate;
}
function Browser({
  vault: folder,
  keyboard = "space",
  resume,
}: Preferences & { resume: ReturnState }) {
  const { snapshot, today, session } = useVault(folder);
  const { push } = useNavigation();
  const [query, setQuery] = useState(resume.query);
  const [filters, setFilters] = useState<Filters>(resume.filters);
  const [requested, setPage] = useState(resume.page);
  const [focus, setFocus] = useState(resume.selection);
  const currentSearch = useRef(query);
  const [ready, setReady] = useState(!!resume.loaded);
  useEffect(() => {
    if (resume.loaded) return;
    let active = true;
    void loadView(folder).then((view) => {
      if (!active) return;
      if (view) {
        if (currentSearch.current) {
          view.page = 1;
          view.selection = undefined;
        }
        Object.assign(resume, view);
        setFocus(view.selection);
        setFilters(view.filters);
        setPage(view.page);
      }
      resume.loaded = true;
      setReady(true);
    });
    return () => {
      active = false;
    };
  }, [folder, resume]);
  const [saving, setSaving] = useState(false);
  const [details, setDetails] = useState(resume.details ?? true);
  const selected = useRef<string | null>(null);
  const lastSpace = useRef(0);
  const rows = useMemo(
    () => results(snapshot?.tasks ?? [], filters, query, today),
    [snapshot, filters, query, today],
  );
  const index = useMemo(() => locate(rows, focus), [rows, focus]);
  const focused = index >= 0 ? rowId(rows[index].task) : undefined;
  const { items, page, pages, total } = paginate(
    rows,
    focused ? Math.floor(index / pageSize) + 1 : requested,
  );
  function clearFocus() {
    selected.current = null;
    resume.selection = undefined;
    setFocus(undefined);
  }
  function select(id: string | null) {
    if (!id || !items.some((row) => rowId(row.task) === id)) {
      selected.current = null;
      return;
    }
    selected.current = id;
    if (resume.selection === id) return;
    resume.selection = id;
    setFocus(id);
    void saveView(folder, filters, page, false, id);
  }
  useEffect(() => {
    if (!ready || !snapshot || snapshot.offline) return;
    if (page !== requested || focus !== focused) {
      resume.page = page;
      resume.selection = focused;
      setFocus(focused);
      setPage(page);
      void saveView(folder, filters, page, false, focused);
    }
    if (resume.saved) {
      resume.saved = false;
      void showToast({ style: Toast.Style.Success, title: "Task saved" });
    }
  }, [
    page,
    requested,
    snapshot,
    resume,
    ready,
    folder,
    filters,
    focus,
    focused,
  ]);
  const canWrite =
    snapshot && !snapshot.unsafe && writable(folder, snapshot.root);
  function editTask(task: Task) {
    const id = rowId(task);
    select(id);
    rememberList();
    push(
      <EditForm
        task={task}
        save={(edit) => save(task, edit)}
        openNote={() => openNote(task)}
      />,
    );
  }
  const mode = canWrite ? "" : " · Read-only";
  const warning = snapshot?.skipped ? ` · ${snapshot.skipped} skipped` : "";
  const summary = `${filterSummary(filters, today)} · ${total} ${total === 1 ? "result" : "results"} · Page ${page} of ${pages}${mode}${warning}`;
  function setSearch(text: string) {
    if (text === currentSearch.current) return;
    currentSearch.current = text;
    resume.query = text;
    if (resume.page !== 1 || resume.selection)
      void saveView(folder, filters, 1);
    clearFocus();
    resume.page = 1;
    setQuery(text);
    setPage((p) => pageForChange(p, "filter"));
  }
  async function toggleBySpace(task: Task) {
    if (
      currentSearch.current ||
      keyboard !== "space" ||
      saving ||
      !canWrite ||
      task.unsafe
    )
      return;
    const now = Date.now();
    const repeated = now - lastSpace.current < 450;
    lastSpace.current = now;
    if (!repeated)
      await save(
        task,
        task.status === "DONE" || task.status === "CANCELLED"
          ? "reopen"
          : "complete",
      );
  }
  // Capture the selected row before clearing a Space sent to the search
  // field. Clearing the search can reset the selection.
  async function searchChanged(text: string) {
    if (
      keyboard !== "space" ||
      text !== " " ||
      currentSearch.current !== "" ||
      !canWrite
    ) {
      setSearch(text);
      return;
    }
    const target = items.find((r) => rowId(r.task) === selected.current);
    void clearSearchBar({ forceScrollToTop: false }).catch(() => {});
    if (!target) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Select a task and press ⌘Enter.",
      });
      return;
    }
    if (target.task.unsafe) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Use Open in Obsidian for this task.",
      });
      return;
    }
    await toggleBySpace(target.task);
  }
  function apply(next: Filters, reset = false) {
    clearFocus();
    resume.filters = next;
    resume.page = 1;
    void saveView(folder, next, 1, reset);
    setFilters(next);
    setPage((p) => pageForChange(p, "filter"));
  }
  function movePage(next: number) {
    if (next < 1 || next > pages) return;
    clearFocus();
    resume.page = next;
    setPage(next);
    return saveView(folder, filters, next);
  }
  function pageActions(direction: -1 | 1) {
    const next = page + direction;
    if (next < 1 || next > pages) return null;
    const back = direction < 0;
    const title = back ? "Previous Page" : "Next Page";
    const icon = back ? Icon.ArrowLeft : Icon.ArrowRight;
    const go = () => movePage(next);
    return (
      <Action
        title={title}
        icon={icon}
        shortcut={{
          modifiers: query ? ["shift"] : [],
          key: back ? "arrowLeft" : "arrowRight",
        }}
        onAction={go}
      />
    );
  }
  function rememberList() {
    Object.assign(resume, { query, filters, page, details });
  }
  function filterForm(initial = filters) {
    rememberList();
    push(<FilterForm initial={initial} apply={apply} />);
  }
  function changePeriod(value: string) {
    // Do not reset the page when the dropdown repeats its current value.
    if (value === filters.period) return;
    if (value === "Custom Range")
      filterForm({ ...filters, period: "Custom Range" });
    else apply({ ...filters, period: value as Period });
  }
  async function openNote(task: Task) {
    try {
      const root = await vaultRoot(folder);
      if (
        root !== snapshot?.root ||
        getPreferenceValues<Preferences>().vault !== folder
      )
        throw new Error("Vault changed.");
      const file = await checkedPath(root, task.path);
      // File opening also works for a sample folder outside registered vaults.
      await open(file, "md.obsidian");
    } catch {
      await showToast({
        style: Toast.Style.Failure,
        title: "Could not open the note. Refresh the list.",
      });
    }
  }
  async function save(task: Task, edit: Edit) {
    if (saving) return false;
    setSaving(true);
    try {
      const root = await vaultRoot(folder);
      if (
        !canWrite ||
        root !== snapshot.root ||
        !writable(folder, root) ||
        getPreferenceValues<Preferences>().vault !== folder
      )
        throw new EditError("This vault is read-only.");
      const raw = await saveTask(root, task, edit);
      await session.current?.refresh();
      if (typeof edit !== "string") {
        const id = rowId({ ...task, raw });
        resume.selection = id;
        if (session.current) setFocus(id);
        void saveView(folder, filters, page, false, id);
      }
      if (session.current) {
        await showToast({ style: Toast.Style.Success, title: "Task saved" });
      } else {
        resume.saved = true;
      }
      return true;
    } catch (error) {
      await session.current?.refresh();
      await showToast({
        style: Toast.Style.Failure,
        title:
          error instanceof EditError
            ? error.message
            : "Review the note before retrying.",
      });
      return false;
    } finally {
      setSaving(false);
    }
  }
  function actions(task?: Task) {
    const editable = task && canWrite && !task.unsafe;
    const terminal = task?.status === "DONE" || task?.status === "CANCELLED";
    const toggleFirst = keyboard === "toggle";
    const secondary = { modifiers: ["cmd" as const], key: "return" as const };
    const toggle = editable && (
      <Action
        key="toggle"
        title={terminal ? "Reopen" : "Complete"}
        icon={terminal ? Icon.Undo : "completed.png"}
        shortcut={toggleFirst ? undefined : secondary}
        onAction={async () => {
          await save(task, terminal ? "reopen" : "complete");
        }}
      />
    );
    const edit = editable && (
      <Action
        key="edit"
        title="Edit Task"
        icon={Icon.Pencil}
        shortcut={toggleFirst ? secondary : undefined}
        onAction={() => editTask(task)}
      />
    );
    return (
      <ActionPanel>
        {task && (
          <ActionPanel.Section
            title={
              task.unsafe ? "Requires Obsidian · No changes applied" : undefined
            }
          >
            {toggleFirst ? toggle : edit}
            {toggleFirst ? edit : toggle}
            {editable && keyboard === "space" && !query && (
              <Action
                title="Toggle with Space"
                icon={Icon.CheckCircle}
                shortcut={{ modifiers: [], key: "space" }}
                onAction={() => toggleBySpace(task)}
              />
            )}
            {editable && !terminal && (
              <Action
                title="Cancel Task"
                icon={Icon.CircleDisabled}
                style={Action.Style.Destructive}
                onAction={async () => {
                  await save(task, "cancel");
                }}
              />
            )}
            <Action
              title="Open in Obsidian"
              icon={Icon.Document}
              shortcut={{ modifiers: ["shift"], key: "return" }}
              onAction={() => openNote(task)}
            />
          </ActionPanel.Section>
        )}
        <ActionPanel.Section title="Browse">
          {task && (
            <Action
              title={details ? "Hide Task Details" : "Show Task Details"}
              icon={Icon.Sidebar}
              shortcut={{ modifiers: ["cmd", "shift"], key: "d" }}
              onAction={() => setDetails(!details)}
            />
          )}
          <Action
            title="Filters"
            icon={Icon.Filter}
            shortcut={{ modifiers: ["cmd", "shift"], key: "f" }}
            onAction={() => filterForm()}
          />
          {pageActions(-1)}
          {pageActions(1)}
          <Action
            title="Reset Filters"
            icon={Icon.RotateAntiClockwise}
            onAction={() => {
              apply(defaults, true);
              setSearch("");
            }}
          />
          <Action
            title="Refresh"
            icon={Icon.ArrowClockwise}
            shortcut={
              Keyboard?.Shortcut?.Common?.Refresh ?? {
                modifiers: ["cmd"],
                key: "r",
              }
            }
            onAction={() => session.current?.refresh()}
          />
          <Action
            title="Vault and Shortcut Preferences"
            icon={Icon.Gear}
            onAction={openExtensionPreferences}
          />
        </ActionPanel.Section>
      </ActionPanel>
    );
  }
  if (!ready)
    return (
      <List
        isLoading
        searchBarPlaceholder="Search task content…"
        searchText={query}
        onSearchTextChange={setSearch}
        filtering={false}
      />
    );
  return (
    <List
      isLoading={!snapshot || saving}
      isShowingDetail={details && items.length > 0}
      filtering={false}
      searchText={query}
      onSearchTextChange={searchChanged}
      selectedItemId={focused}
      onSelectionChange={select}
      searchBarPlaceholder="Search task content…"
      actions={actions()}
      searchBarAccessory={
        <List.Dropdown
          tooltip="Period"
          storeValue={false}
          value={filters.period}
          onChange={changePeriod}
        >
          {/* Raycast can emit the first item on mount even with a controlled
              value. Keep that event from resetting the restored period. */}
          {[filters.period, ...periods.filter((p) => p !== filters.period)].map(
            (p) => (
              <List.Dropdown.Item key={p} value={p} title={p} />
            ),
          )}
        </List.Dropdown>
      }
    >
      {items.length ? (
        <List.Section title={summary}>
          {items.map((r) => {
            const task = r.task;
            const id = rowId(task);
            const view = descriptionView(task.description);
            return (
              <List.Item
                key={id}
                id={id}
                title={view.plain || "Untitled task"}
                icon={statusIcons[task.status]}
                detail={
                  details ? (
                    <List.Item.Detail
                      markdown={taskDetail(r, view.markdown, summary)}
                    />
                  ) : undefined
                }
                subtitle={
                  details
                    ? undefined
                    : {
                        value: basename(task.path, ".md"),
                        tooltip: `${task.path}:${task.line + 1}`,
                      }
                }
                accessories={details ? undefined : accessories(r)}
                actions={actions(task)}
              />
            );
          })}
        </List.Section>
      ) : (
        <List.EmptyView
          icon={snapshot?.offline ? Icon.Warning : Icon.MagnifyingGlass}
          title={
            !snapshot
              ? "Reading vault…"
              : snapshot.offline
                ? "Vault unavailable"
                : "No matching tasks"
          }
          description={
            snapshot?.offline
              ? "Check permissions or reconnect the volume. Use Actions to refresh or choose a folder."
              : `${summary}\nUse Actions to change or reset filters.`
          }
          actions={actions()}
        />
      )}
    </List>
  );
}

export default function Tasks(launch: object) {
  const { vault, keyboard } = getPreferenceValues<Preferences>();
  let resume = navigation.get(launch);
  if (!resume || resume.vault !== vault) {
    resume = { vault, query: "", filters: defaults, page: 1 };
    navigation.set(launch, resume);
  }
  return (
    <Browser key={vault} vault={vault} keyboard={keyboard} resume={resume} />
  );
}
