import { Action, ActionPanel, Color, Icon, Image, Keyboard, List, openExtensionPreferences } from "@raycast/api";
import { useCachedPromise, useCachedState } from "@raycast/utils";
import { hostname } from "node:os";
import { useEffect, useState } from "react";
import { ExitFilter, HistoryEntry, search, shellQuote, tildify } from "../lib/atuin";
import { canSync, preferences, SyncAction, useAtuinPath, useSyncStatus } from "../lib/hooks";

export function AtuinMissingView(props: { error: Error }) {
  return (
    <List.EmptyView
      icon={Icon.Warning}
      title="Atuin Not Found"
      description={props.error.message}
      actions={
        <ActionPanel>
          <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
          <Action.OpenInBrowser title="Install Atuin" url="https://docs.atuin.sh/guide/installation/" />
        </ActionPanel>
      }
    />
  );
}

/** Where Search starts; also what a deeplink's `context` may set. */
export interface SearchLaunch {
  query?: string;
  cwd?: string;
  exit?: ExitFilter;
  showDetail?: boolean;
}

export function SearchHistory(props: { launch?: SearchLaunch }) {
  const launch = props.launch ?? {};
  const prefs = preferences();
  const limit = Number(prefs.limit) || 300;
  const { atuinPath, error: pathError } = useAtuinPath();
  const { status, revalidate: revalidateStatus } = useSyncStatus(atuinPath);
  const syncs = canSync(status);

  const [query, setQuery] = useState(launch.query ?? "");
  const [exit, setExit] = useCachedState<ExitFilter>("exit-filter", "all");
  const [cwd, setCwd] = useState<string | undefined>(launch.cwd);
  const [thisHostOnly, setThisHostOnly] = useCachedState("this-host-only", false);
  const [showDetail, setShowDetail] = useCachedState("show-detail", false);
  // A launch that sets the filter or details pane overrides the remembered choice.
  useEffect(() => {
    if (launch.exit) setExit(launch.exit);
    if (launch.showDetail !== undefined) setShowDetail(launch.showDetail);
  }, []);
  // Only a synced history has commands from other machines to filter out.
  const hostFilter = syncs && thisHostOnly;

  const {
    data: entries = [],
    isLoading,
    error,
    revalidate,
  } = useCachedPromise(
    (bin: string, q: string, e: ExitFilter, dir: string, host: boolean, max: number) =>
      search(bin, { query: q, limit: max, exit: e, cwd: dir || undefined, thisHostOnly: host }),
    [atuinPath ?? "", query, exit, cwd ?? "", hostFilter, limit],
    { execute: Boolean(atuinPath), keepPreviousData: true },
  );

  const scope = [cwd && tildify(cwd), hostFilter && "this Mac"].filter(Boolean).join(", ");
  const context: EntryContext = {
    primary: prefs.primaryAction ?? "paste",
    showDetail,
    toggleDetail: () => setShowDetail((value) => !value),
    cwd,
    setCwd,
    syncs,
    thisHostOnly: hostFilter,
    toggleThisHost: () => setThisHostOnly((value) => !value),
    atuinPath: atuinPath ?? "",
    onSynced: () => {
      revalidate();
      revalidateStatus();
    },
  };

  return (
    <List
      isLoading={isLoading}
      filtering={false}
      throttle
      searchText={query}
      onSearchTextChange={setQuery}
      isShowingDetail={showDetail && entries.length > 0}
      searchBarPlaceholder={scope ? `Search commands run in ${scope}` : "Search shell history"}
      searchBarAccessory={
        <List.Dropdown tooltip="Exit Status" value={exit} onChange={(value) => setExit(value as ExitFilter)}>
          <List.Dropdown.Item title="All Commands" value="all" icon={Icon.List} />
          <List.Dropdown.Item
            title="Succeeded"
            value="success"
            icon={{ source: Icon.CheckCircle, tintColor: Color.Green }}
          />
          <List.Dropdown.Item
            title="Failed"
            value="failure"
            icon={{ source: Icon.XMarkCircle, tintColor: Color.Red }}
          />
        </List.Dropdown>
      }
    >
      {pathError ? (
        <AtuinMissingView error={pathError} />
      ) : error ? (
        <List.EmptyView
          icon={Icon.Warning}
          title="Atuin Search Failed"
          description={error.message}
          actions={
            <ActionPanel>
              <Action title="Retry" icon={Icon.ArrowClockwise} onAction={revalidate} />
              <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
            </ActionPanel>
          }
        />
      ) : isLoading ? null : (
        <List.EmptyView
          icon={Icon.Terminal}
          title={query ? "No Matching Commands" : "No History Yet"}
          description={
            query || scope
              ? "Try fewer words, or widen the filters."
              : 'Add `eval "$(atuin init zsh)"` to your shell config, or import existing history with `atuin import auto`.'
          }
          actions={
            <ActionPanel>
              {cwd && <Action title="Search All Folders" icon={Icon.Globe} onAction={() => setCwd(undefined)} />}
              {hostFilter && (
                <Action title="Include Other Machines" icon={Icon.Monitor} onAction={context.toggleThisHost} />
              )}
              {atuinPath && syncs && <SyncAction atuinPath={atuinPath} onSynced={context.onSynced} />}
            </ActionPanel>
          }
        />
      )}
      {!pathError && !error && entries.map((entry) => <EntryItem key={entry.key} entry={entry} context={context} />)}
    </List>
  );
}

interface EntryContext {
  primary: "paste" | "copy";
  showDetail: boolean;
  toggleDetail: () => void;
  cwd?: string;
  setCwd: (cwd?: string) => void;
  syncs: boolean;
  thisHostOnly: boolean;
  toggleThisHost: () => void;
  atuinPath: string;
  onSynced: () => void;
}

function exitImage(entry: HistoryEntry): Image.ImageLike {
  if (entry.exit === null) return { source: Icon.Terminal, tintColor: Color.SecondaryText };
  if (entry.exit === 0) return { source: Icon.CheckCircle, tintColor: Color.Green };
  return { source: Icon.XMarkCircle, tintColor: Color.Red };
}

function exitTooltip(entry: HistoryEntry): string {
  return entry.exit === null ? "Exit status unknown" : `Exit ${entry.exit}`;
}

const THIS_HOST = hostname();

function EntryItem({ entry, context }: { entry: HistoryEntry; context: EntryContext }) {
  const { showDetail } = context;
  const [firstLine, ...more] = entry.command.split("\n");
  const title = more.length ? `${firstLine} …` : firstLine;
  // Only synced history has commands from other machines. Without sync, every
  // entry is from this Mac, even if it has since been renamed.
  const otherHost = context.syncs && entry.host && entry.host !== THIS_HOST ? entry.host : undefined;

  const paste = <Action.Paste key="paste" title="Paste to Frontmost App" content={entry.command} />;
  const copy = <Action.CopyToClipboard key="copy" title="Copy Command" content={entry.command} />;

  const accessories: List.Item.Accessory[] = showDetail
    ? []
    : [
        ...(otherHost
          ? [{ tag: { value: otherHost.replace(/\.local$/, ""), color: Color.Blue }, icon: Icon.Monitor }]
          : []),
        ...(entry.exit !== null && entry.exit !== 0
          ? [{ tag: { value: `exit ${entry.exit}`, color: Color.Red } }]
          : []),
        ...(entry.duration ? [{ text: entry.duration, icon: Icon.Clock, tooltip: "Duration" }] : []),
        { date: entry.time, tooltip: entry.time.toLocaleString() },
      ];

  return (
    <List.Item
      icon={{ value: exitImage(entry), tooltip: exitTooltip(entry) }}
      title={title}
      subtitle={!showDetail && entry.directory ? tildify(entry.directory) : undefined}
      accessories={accessories}
      detail={
        showDetail ? (
          <List.Item.Detail
            markdown={"```sh\n" + entry.command.replace(/```/g, "`​``") + "\n```"}
            metadata={
              <List.Item.Detail.Metadata>
                <List.Item.Detail.Metadata.Label
                  title="Folder"
                  text={entry.directory ? tildify(entry.directory) : "—"}
                />
                <List.Item.Detail.Metadata.Label
                  title="Exit Status"
                  text={entry.exit === null ? "unknown" : String(entry.exit)}
                  icon={exitImage(entry)}
                />
                <List.Item.Detail.Metadata.Label title="Duration" text={entry.duration ?? "—"} />
                <List.Item.Detail.Metadata.Label title="Last Run" text={entry.time.toLocaleString()} />
                <List.Item.Detail.Metadata.Label title="Host" text={`${entry.user}@${entry.host}`} />
              </List.Item.Detail.Metadata>
            }
          />
        ) : null
      }
      actions={
        <ActionPanel title={firstLine.slice(0, 40)}>
          <ActionPanel.Section>{context.primary === "paste" ? [paste, copy] : [copy, paste]}</ActionPanel.Section>
          <ActionPanel.Section>
            {entry.directory && (
              <Action.Paste
                title="Paste in Original Folder"
                icon={Icon.ArrowRight}
                content={`cd ${shellQuote(entry.directory)} && ${entry.command}`}
                shortcut={{ modifiers: ["cmd", "shift"], key: "enter" }}
              />
            )}
            {entry.directory && !context.cwd && (
              <Action
                title="Search This Folder's History"
                icon={Icon.Folder}
                shortcut={{ modifiers: ["cmd"], key: "f" }}
                onAction={() => context.setCwd(entry.directory!)}
              />
            )}
            {context.cwd && (
              <Action
                title="Search All Folders"
                icon={Icon.Globe}
                shortcut={{ modifiers: ["cmd"], key: "f" }}
                onAction={() => context.setCwd(undefined)}
              />
            )}
            {context.syncs && (
              <Action
                title={context.thisHostOnly ? "Include Other Machines" : "Only This Mac"}
                icon={Icon.Monitor}
                shortcut={{ modifiers: ["cmd"], key: "m" }}
                onAction={context.toggleThisHost}
              />
            )}
            {entry.directory && (
              <Action.CopyToClipboard
                title="Copy Folder Path"
                content={entry.directory}
                shortcut={Keyboard.Shortcut.Common.CopyPath}
              />
            )}
            {entry.directory && <Action.ShowInFinder path={entry.directory} />}
          </ActionPanel.Section>
          <ActionPanel.Section>
            {context.syncs && <SyncAction atuinPath={context.atuinPath} onSynced={context.onSynced} />}
            <Action
              title="Toggle Details"
              icon={Icon.Sidebar}
              shortcut={{ modifiers: ["cmd"], key: "i" }}
              onAction={context.toggleDetail}
            />
            <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
          </ActionPanel.Section>
        </ActionPanel>
      }
    />
  );
}
