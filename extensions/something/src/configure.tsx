import { Action, ActionPanel, Color, Form, Icon, List, Toast, showToast, useNavigation, Keyboard } from "@raycast/api";
import { showFailureToast, useForm } from "@raycast/utils";
import { basename, dirname } from "node:path";
import { useCallback, useEffect, useState } from "react";
import {
  DaemonConfig,
  configPath,
  DaemonVersionError,
  describe,
  expandHome,
  isConnectionError,
  isIndexing,
  readConfig,
  setConfig,
  tildify,
} from "./daemon";
import { SetupHelp, UPGRADE_COMMAND } from "./setup-help";

/** A bare name has no slash: the daemon leaves out everything with that name. */
function isName(entry: string): boolean {
  return !entry.includes("/") && !entry.startsWith("~");
}

function unique(items: string[]): string[] {
  return [...new Set(items)];
}

export default function Command() {
  const [config, setConfigState] = useState<DaemonConfig>();
  const [loadError, setLoadError] = useState<string>();
  const [isLoading, setIsLoading] = useState(true);
  const [reindexing, setReindexing] = useState(false);

  // The daemon alone writes the file, so this is always what it saved last
  const reload = useCallback(() => {
    try {
      setConfigState(readConfig());
      setLoadError(undefined);
    } catch (e) {
      setLoadError(describe(e));
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(reload, [reload]);

  // After a change to what is indexed, watch the daemon rebuild it
  useEffect(() => {
    if (!reindexing) return;
    let cancelled = false;
    const timer = setInterval(async () => {
      try {
        if (await isIndexing()) return;
      } catch (e) {
        // Gone, or restarting: we can't tell whether the index finished, so don't claim it did
        if (cancelled) return;
        setReindexing(false);
        showFailureToast(isConnectionError(e) ? new Error("Restart it to finish reindexing") : e, {
          title: "Lost contact with something-daemon",
        });
        return;
      }
      if (cancelled) return;
      setReindexing(false);
      showToast({ style: Toast.Style.Success, title: "Index is up to date" });
    }, 1000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [reindexing]);

  /** Sends `change` to the daemon. Resolves to whether it was accepted. */
  async function apply(change: Partial<DaemonConfig>, done: string): Promise<boolean> {
    const toast = await showToast({ style: Toast.Style.Animated, title: "Saving…" });
    try {
      const before = config;
      const saved = await setConfig(change);
      reload();
      const scopeChanged =
        before === undefined ||
        before.include.join("\n") !== saved.include.join("\n") ||
        before.exclude.join("\n") !== saved.exclude.join("\n");
      toast.style = Toast.Style.Success;
      toast.title = done;
      if (scopeChanged) {
        toast.message = "Reindexing…";
        setReindexing(true);
      }
      return true;
    } catch (e) {
      toast.style = Toast.Style.Failure;
      const tooOld = e instanceof DaemonVersionError;
      toast.title = tooOld
        ? "something-daemon needs an update"
        : isConnectionError(e)
          ? "Can't reach something-daemon"
          : "Not saved";
      toast.message = tooOld
        ? `${describe(e)}. Run: ${UPGRADE_COMMAND}`
        : isConnectionError(e)
          ? "Start it to change the config"
          : describe(e);
      return false;
    }
  }

  const addInclude = (paths: string[]) =>
    apply({ include: unique([...(config?.include ?? []), ...paths]) }, "Folder added");
  const addExclude = (entries: string[]) =>
    apply({ exclude: unique([...(config?.exclude ?? []), ...entries]) }, "Exclusion added");
  const removeInclude = (path: string) =>
    apply({ include: (config?.include ?? []).filter((p) => p !== path) }, "Folder removed");
  const removeExclude = (entry: string) =>
    apply({ exclude: (config?.exclude ?? []).filter((p) => p !== entry) }, "Exclusion removed");

  // The first action is what Enter does, so each section leads with its own add action
  const sharedActions = (first: "include" | "exclude") => {
    const include = (
      <Action.Push
        key="include"
        title="Add Folder to Index…"
        icon={Icon.PlusCircle}
        shortcut={Keyboard.Shortcut.Common.New}
        target={<AddFolderForm onSubmit={addInclude} />}
      />
    );
    const exclude = (
      <Action.Push
        key="exclude"
        title="Exclude Path or Name…"
        icon={Icon.MinusCircle}
        shortcut={{ modifiers: ["cmd", "shift"], key: "n" }}
        target={<ExcludeForm onSubmit={addExclude} />}
      />
    );
    return <>{first === "include" ? [include, exclude] : [exclude, include]}</>;
  };

  if (!isLoading && config === undefined) {
    return (
      <List>
        {loadError ? (
          <List.EmptyView icon={Icon.ExclamationMark} title="Can't read the config" description={loadError} />
        ) : (
          <SetupHelp />
        )}
      </List>
    );
  }

  return (
    <List isLoading={isLoading || reindexing} searchBarPlaceholder="Filter settings…">
      <List.Section title="Indexed Folders" subtitle={reindexing ? "Reindexing…" : undefined}>
        {config?.include.map((path) => (
          <List.Item
            key={path}
            icon={{ fileIcon: path }}
            title={basename(path) || path}
            subtitle={tildify(dirname(path))}
            accessories={[{ icon: Icon.CheckCircle, tooltip: "Indexed" }]}
            actions={
              <ActionPanel>
                <ActionPanel.Section>
                  <Action.ShowInFinder path={path} />
                  <Action.CopyToClipboard title="Copy Path" content={path} />
                  <Action
                    title="Stop Indexing This Folder"
                    icon={Icon.Trash}
                    style={Action.Style.Destructive}
                    shortcut={{ modifiers: ["ctrl"], key: "x" }}
                    onAction={() => removeInclude(path)}
                  />
                </ActionPanel.Section>
                <ActionPanel.Section>{sharedActions("include")}</ActionPanel.Section>
              </ActionPanel>
            }
          />
        ))}
        <List.Item
          icon={{ source: Icon.PlusCircle, tintColor: Color.Green }}
          title="Add Folder to Index…"
          actions={<ActionPanel>{sharedActions("include")}</ActionPanel>}
        />
      </List.Section>

      <List.Section title="Left Out" subtitle="Paths, or names anywhere">
        {config?.exclude.map((entry) => (
          <List.Item
            key={entry}
            icon={isName(entry) ? { source: Icon.Tag, tintColor: Color.Orange } : { fileIcon: entry }}
            title={isName(entry) ? entry : basename(entry) || entry}
            subtitle={isName(entry) ? "Any file or folder with this name" : tildify(dirname(entry))}
            accessories={[{ tag: isName(entry) ? "name" : "path" }]}
            actions={
              <ActionPanel>
                <ActionPanel.Section>
                  {!isName(entry) && <Action.ShowInFinder path={entry} />}
                  <Action.CopyToClipboard title="Copy" content={entry} />
                  <Action
                    title="Include Again"
                    icon={Icon.Trash}
                    style={Action.Style.Destructive}
                    shortcut={{ modifiers: ["ctrl"], key: "x" }}
                    onAction={() => removeExclude(entry)}
                  />
                </ActionPanel.Section>
                <ActionPanel.Section>{sharedActions("exclude")}</ActionPanel.Section>
              </ActionPanel>
            }
          />
        ))}
        <List.Item
          icon={{ source: Icon.PlusCircle, tintColor: Color.Red }}
          title="Exclude Path or Name…"
          actions={<ActionPanel>{sharedActions("exclude")}</ActionPanel>}
        />
      </List.Section>

      <List.Section title="Config File">
        <List.Item
          icon={Icon.Document}
          title="Managed by the daemon"
          subtitle={tildify(configPath())}
          actions={
            <ActionPanel>
              <Action.ShowInFinder path={configPath()} />
              <Action.CopyToClipboard title="Copy Path" content={configPath()} />
            </ActionPanel>
          }
        />
      </List.Section>
    </List>
  );
}

function AddFolderForm({ onSubmit }: { onSubmit: (paths: string[]) => Promise<boolean> }) {
  const { pop } = useNavigation();
  const { handleSubmit, itemProps, setValidationError } = useForm<{ folders: string[]; typed: string }>({
    // The form closes when the daemon accepts, and stays open to be fixed when not
    async onSubmit(values) {
      const typed = values.typed.trim();
      const paths = [...values.folders, ...(typed ? [expandHome(typed)] : [])];
      if (paths.length === 0) {
        setValidationError("folders", "Choose a folder or type a path");
        return false;
      }
      if (await onSubmit(paths)) pop();
    },
  });

  return (
    <Form
      navigationTitle="Add Folder to Index"
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Index Folder" onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.FilePicker
        title="Folders"
        canChooseDirectories
        canChooseFiles={false}
        allowMultipleSelection
        {...itemProps.folders}
      />
      <Form.TextField
        title="Or a Path"
        placeholder="~/code"
        info="Folders under it are indexed and watched for changes. Anything already indexed is kept."
        {...itemProps.typed}
      />
    </Form>
  );
}

function ExcludeForm({ onSubmit }: { onSubmit: (entries: string[]) => Promise<boolean> }) {
  const { pop } = useNavigation();
  const { handleSubmit, itemProps, setValidationError } = useForm<{ picked: string[]; typed: string }>({
    async onSubmit(values) {
      const typed = values.typed.trim();
      const entries = [
        ...values.picked,
        ...(typed ? [typed.includes("/") || typed.startsWith("~") ? expandHome(typed) : typed] : []),
      ];
      if (entries.length === 0) {
        setValidationError("picked", "Choose something, or type a path or name");
        return false;
      }
      if (await onSubmit(entries)) pop();
    },
  });

  return (
    <Form
      navigationTitle="Exclude from the Index"
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Exclude" onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.FilePicker
        title="Files or Folders"
        allowMultipleSelection
        canChooseDirectories
        showHiddenFiles
        {...itemProps.picked}
      />
      <Form.TextField
        title="Or a Name or Path"
        placeholder="node_modules"
        info="A name with no slash, like node_modules or .git, leaves out every file and folder called that. A path leaves out just that one, with everything under it."
        {...itemProps.typed}
      />
    </Form>
  );
}
