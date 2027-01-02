import { readFile, stat } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";
import {
  Action,
  ActionPanel,
  AI,
  Alert,
  Clipboard,
  closeMainWindow,
  Color,
  confirmAlert,
  environment,
  getPreferenceValues,
  getSelectedFinderItems,
  Icon,
  Keyboard,
  List,
  showHUD,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { showFailureToast, useLocalStorage, usePromise } from "@raycast/utils";
import { type ReactNode, useMemo, useState } from "react";
import { Explain } from "./components/explain.tsx";
import { FolderPicker } from "./components/folder-picker.tsx";
import { OutputLines, STATUS } from "./components/output-lines.tsx";
import { ParameterForm } from "./components/parameter-form.tsx";
import {
  codeBlock,
  formatDuration,
  matchCommands,
  outputLanguage,
  parameters,
  parseHistory,
  risk,
  shortPath,
} from "./lib/commands.ts";
import { deleteJob, type JobState, logPath, pickShell, readOutput, startJob, stopJob } from "./lib/jobs.ts";
import { typedPath } from "./lib/folders.ts";
import { useFolderMatches } from "./use-folder-matches.ts";
import { JOBS_FOLDER, useJobs } from "./use-jobs.ts";

const HOME = homedir();
/** The dropdown entry that opens the folder picker. It cannot be a path, because it has no slash. */
const CHOOSE_FOLDER = "choose-folder";
/** Lines that fit next to the list. A running job shows its newest lines, because the view cannot scroll by itself. */
const VISIBLE_LINES = 13;

async function readShellHistory(): Promise<string[]> {
  if (!getPreferenceValues<Preferences>().useShellHistory) return [];
  const name = pickShell().endsWith("bash") ? ".bash_history" : ".zsh_history";
  try {
    return parseHistory(await readFile(path.join(HOME, name)));
  } catch {
    return []; // There may be no history file.
  }
}

function jobMarkdown(job: JobState): string {
  const { text, isCut } = readOutput(JOBS_FOLDER, job.id);
  const command = codeBlock(job.command, "bash");
  if (job.status === "running") {
    return text ? `${command}\n\n${codeBlock(text.split("\n").slice(-VISIBLE_LINES).join("\n"))}` : command;
  }
  const note = isCut ? "*Only the end is shown. Use “Open Full Output” to see everything.*\n\n" : "";
  return `${command}\n\n${note}${text ? codeBlock(text, outputLanguage(job.command, text)) : "*No output*"}`;
}

function jobSummary(job: JobState): string {
  if (job.status === "running") return formatDuration(Date.now() - job.startedAt);
  if (job.status === "failed") return `exit ${job.exitCode}`;
  if (job.status === "stopped") return "stopped";
  return job.endedAt ? formatDuration(job.endedAt - job.startedAt) : "";
}

export default function Run() {
  const { push } = useNavigation();
  const { jobs, isLoading, refresh } = useJobs();
  const { data: shellHistory = [] } = usePromise(readShellHistory);
  const saved = useLocalStorage<string[]>("saved-commands", []);
  const picked = useLocalStorage<{ folder: string; at: number }>("folder");
  const recent = useLocalStorage<string[]>("recent-folders", []);
  const clearedAt = useLocalStorage<number>("cleared-at", 0);
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState<string>();
  const savedCommands = saved.value ?? [];

  // The current folder is whatever happened last: a folder picked by hand, or a command that changed it.
  const folder = useMemo(() => {
    const moved = jobs
      .filter((job) => job.endCwd && job.endCwd !== job.cwd)
      .reduce<JobState | undefined>((last, job) => ((job.endedAt ?? 0) > (last?.endedAt ?? 0) ? job : last), undefined);
    const manual = picked.value;
    return (moved && (moved.endedAt ?? 0) > (manual?.at ?? 0) ? moved.endCwd : manual?.folder) ?? HOME;
  }, [jobs, picked.value]);
  const folders = useMemo(
    () => [...new Set([folder, ...(recent.value ?? []), ...jobs.map((job) => job.cwd), HOME])].slice(0, 15),
    [folder, jobs, recent.value],
  );

  // Raycast filters the dropdown itself and does not report what is typed there, so nearby folders are listed up front.
  const inside = useFolderMatches("", folder)
    .matches.slice(0, 100)
    .filter((item) => !folders.includes(item));
  const inHome = useFolderMatches("", HOME).matches.filter((item) => !folders.includes(item) && !inside.includes(item));

  const typedFolder = typedPath(query);
  const typed = useFolderMatches(typedFolder, folder);
  const isOnlyPath = typedFolder !== undefined && !/^\s*cd\s/.test(query);
  const visibleJobs = jobs.filter((job) => job.status === "running" || job.startedAt > (clearedAt.value ?? 0));
  const isWaiting = isOnlyPath && typed.isLoading;
  const typedFolders = [
    ...(isOnlyPath && !typed.filter && !typed.error ? [typed.folder] : []),
    ...typed.matches.slice(0, 50),
  ];

  async function changeFolder(next: string) {
    await picked.setValue({ folder: next, at: Date.now() });
    await recent.setValue([next, ...(recent.value ?? []).filter((item) => item !== next)].slice(0, 15));
  }

  const chooseFolder = () => push(<FolderPicker start={folder} onPick={(next) => void changeFolder(next)} />);

  /** Tells whether the command started. */
  async function run(command: string, options: { inBackground?: boolean; isFilled?: boolean } = {}): Promise<boolean> {
    const text = command.trim();
    if (!text) return false;
    if (text === "clear") {
      // There is no terminal screen to clear, so earlier runs are hidden. Their output is kept.
      await clearedAt.setValue(Date.now());
      setQuery("");
      return true;
    }
    if (!options.isFilled && parameters(text).length > 0) {
      push(<ParameterForm template={text} onRun={(filled) => run(filled, { ...options, isFilled: true })} />);
      return false;
    }
    const reason = risk(text);
    const isConfirmed =
      !reason ||
      (await confirmAlert({
        title: "Run this command?",
        message: `${text}\n\nThis ${reason}.`,
        icon: { source: Icon.Warning, tintColor: Color.Red },
        primaryAction: { title: "Run", style: Alert.ActionStyle.Destructive },
      }));
    if (!isConfirmed) return false;

    try {
      const job = await startJob(JOBS_FOLDER, text, folder, { notify: options.inBackground });
      if (options.inBackground) {
        await showHUD("Running in the background");
        await closeMainWindow();
        return true;
      }
      setQuery("");
      await refresh();
      setSelectedId(job.id);
      return true;
    } catch (error) {
      await showFailureToast(error, { title: "Could not run the command" });
      return false;
    }
  }

  async function useFinderFolder() {
    try {
      const [item] = await getSelectedFinderItems();
      if (!item) throw new Error("Select a file or folder in Finder first");
      const isFolder = (await stat(item.path)).isDirectory();
      await changeFolder(isFolder ? item.path.replace(/(.)\/$/, "$1") : path.dirname(item.path));
    } catch (error) {
      await showFailureToast(error, { title: "Could not use the Finder folder" });
    }
  }

  async function clearRuns() {
    const isConfirmed = await confirmAlert({
      title: "Clear all finished runs?",
      message: "Their output will be deleted. Saved commands and your shell history stay.",
      primaryAction: { title: "Clear", style: Alert.ActionStyle.Destructive },
    });
    if (!isConfirmed) return;
    await changeFolder(folder); // It may come from a run that is about to go.
    await Promise.all(jobs.filter((j) => j.status !== "running").map((job) => deleteJob(JOBS_FOLDER, job.id)));
    await refresh();
  }

  // Enter only runs what is in the search bar. On any other row it fills the search bar, because the list can change
  // under the selection, and running the wrong old command can do real damage.
  const typedActions = (command: string) => (
    <>
      <Action title="Run" icon={Icon.Play} onAction={() => run(command)} />
      <Action title="Run in Background" icon={Icon.Moon} onAction={() => run(command, { inBackground: true })} />
    </>
  );
  const reuseAction = (command: string) => (
    <Action
      title="Put in Search Bar"
      icon={Icon.Pencil}
      onAction={() => {
        setQuery(command);
        setSelectedId("typed"); // Otherwise the selection stays on a similar old command, and Enter does not run this one.
      }}
    />
  );

  const saveAction = (command: string) =>
    savedCommands.includes(command) ? (
      <Action
        title="Remove from Saved Commands"
        icon={Icon.StarDisabled}
        shortcut={Keyboard.Shortcut.Common.Pin}
        onAction={() => saved.setValue(savedCommands.filter((c) => c !== command))}
      />
    ) : (
      <Action
        title="Save Command"
        icon={Icon.Star}
        shortcut={Keyboard.Shortcut.Common.Pin}
        onAction={async () => {
          await saved.setValue([command, ...savedCommands]);
          await showToast({ style: Toast.Style.Success, title: "Command saved" });
        }}
      />
    );

  const folderActions = (
    <ActionPanel.Section title="Folder">
      <Action
        title="Choose Folder"
        icon={Icon.Folder}
        shortcut={{ modifiers: ["cmd", "shift"], key: "g" }}
        onAction={chooseFolder}
      />
      <Action
        title="Use Folder from Finder"
        icon={Icon.Finder}
        shortcut={{ modifiers: ["cmd", "shift"], key: "f" }}
        onAction={useFinderFolder}
      />
      <Action.Open
        title="Open Folder in Terminal"
        icon={Icon.Terminal}
        target={folder}
        application="com.apple.Terminal"
      />
    </ActionPanel.Section>
  );

  const commandItem = (id: string, command: string, icon: List.Item.Props["icon"], title = command): ReactNode => {
    const reason = risk(command);
    const names = parameters(command);
    const notes = [
      `Runs in \`${shortPath(folder)}\``,
      ...(names.length > 0 ? [`Asks for: ${names.join(", ")}`] : []),
      ...(reason ? [`⚠️ This ${reason}. You will be asked first.`] : []),
    ];
    return (
      <List.Item
        key={id}
        id={id}
        icon={icon}
        title={title}
        detail={<List.Item.Detail markdown={`${codeBlock(command, "bash")}\n\n${notes.join("\n\n")}`} />}
        actions={
          <ActionPanel>
            {id === "typed" ? typedActions(command) : reuseAction(command)}
            {saveAction(command)}
            <Action.CopyToClipboard
              title="Copy Command"
              content={command}
              shortcut={Keyboard.Shortcut.Common.CopyName}
            />
            {folderActions}
          </ActionPanel>
        }
      />
    );
  };

  const jobItem = (job: JobState): ReactNode => (
    <List.Item
      key={job.id}
      id={job.id}
      icon={{ value: STATUS[job.status], tooltip: job.status }}
      title={job.command}
      accessories={[
        {
          text: { value: jobSummary(job), color: STATUS[job.status].tintColor },
          tooltip: shortPath(job.cwd),
        },
      ]}
      detail={<List.Item.Detail markdown={jobMarkdown(job)} />}
      actions={
        <ActionPanel>
          {job.status !== "running" && reuseAction(job.command)}
          <Action.Push
            title="Browse Output"
            icon={Icon.List}
            shortcut={{ modifiers: ["cmd"], key: "l" }}
            target={<OutputLines job={job} />}
          />
          {job.status === "running" && (
            <Action
              title="Stop"
              icon={Icon.Stop}
              shortcut={{ modifiers: ["ctrl"], key: "c" }}
              onAction={async () => {
                await stopJob(JOBS_FOLDER, job);
                await refresh();
              }}
            />
          )}
          <ActionPanel.Section>
            <Action
              title="Copy Output"
              icon={Icon.Clipboard}
              shortcut={Keyboard.Shortcut.Common.Copy}
              onAction={async () => {
                await Clipboard.copy(readOutput(JOBS_FOLDER, job.id, Infinity).text);
                await showToast({ style: Toast.Style.Success, title: "Output copied" });
              }}
            />
            <Action.CopyToClipboard
              title="Copy Command"
              content={job.command}
              shortcut={Keyboard.Shortcut.Common.CopyName}
            />
            <Action.Open
              title="Open Full Output"
              icon={Icon.Document}
              shortcut={Keyboard.Shortcut.Common.Open}
              target={logPath(JOBS_FOLDER, job.id)}
              application="com.apple.TextEdit"
            />
            {environment.canAccess(AI) && job.status !== "running" && (
              <Action.Push
                title="Explain with AI"
                icon={Icon.Stars}
                target={<Explain job={job} output={readOutput(JOBS_FOLDER, job.id).text} />}
              />
            )}
            {saveAction(job.command)}
          </ActionPanel.Section>
          {folderActions}
          {job.status !== "running" && (
            <ActionPanel.Section>
              <Action
                title="Delete Run"
                icon={Icon.Trash}
                style={Action.Style.Destructive}
                shortcut={Keyboard.Shortcut.Common.Remove}
                onAction={async () => {
                  const isConfirmed = await confirmAlert({
                    title: "Delete this run?",
                    message: "Its output will be deleted too.",
                    primaryAction: { title: "Delete", style: Alert.ActionStyle.Destructive },
                    rememberUserChoice: true,
                  });
                  if (!isConfirmed) return;
                  if (job.endCwd === folder) await changeFolder(folder);
                  await deleteJob(JOBS_FOLDER, job.id);
                  await refresh();
                }}
              />
              <Action
                title="Clear Finished Runs"
                icon={Icon.Trash}
                style={Action.Style.Destructive}
                shortcut={Keyboard.Shortcut.Common.RemoveAll}
                onAction={clearRuns}
              />
            </ActionPanel.Section>
          )}
        </ActionPanel>
      }
    />
  );

  const folderSection = typedFolders.length > 0 && (
    <List.Section title="Folders">
      {typedFolders.map((item) => (
        <List.Item
          key={`folder ${item}`}
          icon={Icon.Folder}
          title={shortPath(item)}
          detail={
            <List.Item.Detail markdown={`${codeBlock(shortPath(item))}\n\nEnter makes this the current folder.`} />
          }
          actions={
            <ActionPanel>
              <Action
                title="Go to Folder"
                icon={Icon.ArrowRight}
                onAction={async () => {
                  await changeFolder(item);
                  setQuery("");
                }}
              />
              <Action
                title="Show Folders Inside"
                icon={Icon.ChevronRight}
                shortcut={Keyboard.Shortcut.Common.Open}
                onAction={() => setQuery(`${isOnlyPath ? "" : "cd "}${shortPath(item).replace(/\/$/, "")}/`)}
              />
            </ActionPanel>
          }
        />
      ))}
    </List.Section>
  );

  const text = query.trim();
  const history = useMemo(() => {
    if (!text) return [];
    const all = [...new Set([...jobs.map(({ command }) => command), ...shellHistory])];
    return matchCommands(all, text, 20).filter((command) => !savedCommands.includes(command));
  }, [text, jobs, shellHistory, savedCommands]);
  const visibleSaved = text ? matchCommands(savedCommands, text, 20) : savedCommands;

  // Shown together, because Raycast keeps the first row it gets selected, and that should be the newest run.
  const isReady = !isLoading && !saved.isLoading && !clearedAt.isLoading;

  return (
    <List
      isLoading={!isReady || picked.isLoading}
      isShowingDetail={text !== "" || visibleJobs.length > 0 || savedCommands.length > 0}
      filtering={false}
      searchText={query}
      onSearchTextChange={setQuery}
      searchBarPlaceholder="Type a command"
      selectedItemId={selectedId}
      onSelectionChange={(id) => id === selectedId && setSelectedId(undefined)}
      searchBarAccessory={
        <List.Dropdown
          tooltip="Folder (⌘⇧G to browse)"
          value={folder}
          onChange={(next) => {
            if (next === CHOOSE_FOLDER) chooseFolder();
            else if (next !== folder) void changeFolder(next);
          }}
        >
          {[
            { title: "Recent", items: folders },
            { title: `Inside ${shortPath(folder)}`, items: inside },
            { title: "Home", items: inHome },
          ].map(({ title, items }) => (
            <List.Dropdown.Section key={title} title={title}>
              {items.map((item) => (
                <List.Dropdown.Item key={item} title={shortPath(item)} value={item} icon={Icon.Folder} />
              ))}
            </List.Dropdown.Section>
          ))}
          <List.Dropdown.Section>
            <List.Dropdown.Item title="Choose Another Folder…" value={CHOOSE_FOLDER} icon={Icon.MagnifyingGlass} />
          </List.Dropdown.Section>
        </List.Dropdown>
      }
    >
      {isOnlyPath && folderSection}
      {/* Until the folders of a path arrive nothing else is shown, or another row would keep the selection. */}
      {text && !isWaiting && commandItem("typed", text, { source: Icon.Play, tintColor: Color.Green }, `Run ${text}`)}
      {!isOnlyPath && folderSection}
      {!text && isReady && <List.Section title="Runs">{visibleJobs.map(jobItem)}</List.Section>}
      <List.Section title="Saved Commands">
        {(isWaiting || !isReady ? [] : visibleSaved).map((command) =>
          commandItem(`saved ${command}`, command, Icon.Star),
        )}
      </List.Section>
      <List.Section title="History">
        {(isWaiting ? [] : history).map((command) => commandItem(`history ${command}`, command, Icon.Clock))}
      </List.Section>
      {isReady && (
        <List.EmptyView
          icon={Icon.Terminal}
          title="Type a Command and Press Enter"
          description="cd is remembered, and commands go on when you close Raycast."
        />
      )}
    </List>
  );
}
