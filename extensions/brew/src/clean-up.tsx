/**
 * Clean Up: review what `brew cleanup` would remove, then remove it.
 */

import { useState } from "react";
import { Action, ActionPanel, Color, Detail, Icon, Keyboard, List, popToRoot } from "@raycast/api";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { FixKeg } from "./components/fixKeg";
import { RefreshAction } from "./components/actionPanels";
import { ERROR_ICON, IN_PROGRESS_ICON, STATUS_COLOR, UP_TO_DATE_ICON, WARNING_ICON } from "./components/palette";
import { useCleanup } from "./hooks/useCleanup";
import {
  brewCleanupCommand,
  codeBlock,
  fixGroup,
  formatCount,
  getErrorMessage,
  isBrewLockError,
  planCleanup,
  preferences,
  type BlockedKeg,
  type CleanupItem,
  type CleanupSkip,
  type ExecError,
} from "./utils";
import { useTerminalApp } from "./utils/terminal";

const PENDING_ICON = { source: Icon.Circle, tintColor: STATUS_COLOR.muted };
const BLOCKED_ICON = { source: Icon.Lock, tintColor: STATUS_COLOR.error };
const SKIPPED_ICON = { source: Icon.MinusCircle, tintColor: STATUS_COLOR.muted };

const SECTIONS: { kind: CleanupItem["kind"]; title: string }[] = [
  { kind: "keg", title: "Old Versions" },
  { kind: "dependency", title: "Unused Dependencies to Uninstall" },
  { kind: "download", title: "Cached Downloads" },
  { kind: "other", title: "Logs and Other Caches" },
];

const bySize = (a: CleanupItem, b: CleanupItem) => b.bytes - a.bytes || a.name.localeCompare(b.name);

export default function Main() {
  return (
    <ErrorBoundary>
      <CleanUpContent />
    </ErrorBoundary>
  );
}

function CleanUpContent() {
  const [pruneAll, setPruneAll] = useState(preferences.withoutThreshold);
  const [searchText, setSearchText] = useState("");
  const cleanup = useCleanup(pruneAll);
  const { data, error, isLoading, ready, run, outcome, rescan } = cleanup;
  const { terminalName, terminalIcon, runCommandInTerminal } = useTerminalApp();

  if (error && !isLoading && !isBrewLockError(error)) {
    const { stderr, stdout } = error as Partial<ExecError>;
    const output = [stderr, stdout].filter(Boolean).join("\n").trim() || getErrorMessage(error);
    return (
      <Detail
        markdown={`# Homebrew couldn't finish the check\n\n${codeBlock(output, "text")}`}
        actions={
          <ActionPanel>
            <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={() => rescan()} />
            <Action.CopyToClipboard title="Copy Logs" content={output} shortcut={Keyboard.Shortcut.Common.Copy} />
          </ActionPanel>
        }
      />
    );
  }

  const plan = data && planCleanup(data.items, data.blocked);
  const blocked = outcome?.blocked ?? data?.blocked ?? [];
  const skipped = outcome?.skipped ?? data?.skipped ?? [];
  const waiting = data?.waiting ?? [];
  const command = brewCleanupCommand(pruneAll);
  // A terminal would not know what this view is holding back.
  const canRunInTerminal = ready && blocked.length === 0 && data?.skips.length === 0;

  const refresh = <RefreshAction onRefresh={() => rescan()} />;
  const otherMode = ready && !pruneAll && (
    <Action title="Include All Downloads and Logs" icon={Icon.Download} onAction={() => setPruneAll(true)} />
  );
  const cleanUpAll = ready && !outcome && plan && plan.items.length > 0 && (
    <Action
      title={`Clean up ${formatCount(plan.items.length, "Item")}…`}
      icon={Icon.Trash}
      style={Action.Style.Destructive}
      onAction={() => cleanup.cleanUp()}
    />
  );
  const runInTerminal = canRunInTerminal && !outcome && (
    <Action
      title={`Run Cleanup in ${terminalName}…`}
      icon={terminalIcon}
      style={Action.Style.Destructive}
      shortcut={Keyboard.Shortcut.Common.OpenWith}
      onAction={async () => {
        if (!(await cleanup.confirmAll())) return;
        if (await runCommandInTerminal(command)) await popToRoot(); // this list is out of date from here on
      }}
    />
  );
  const copyLogs = outcome && (
    <Action.CopyToClipboard title="Copy Logs" content={outcome.log} shortcut={Keyboard.Shortcut.Common.Copy} />
  );
  const skipAction = (name: string) =>
    ready &&
    !outcome && (
      <Action
        title={`Always Skip ${name}`}
        icon={Icon.MinusCircle}
        shortcut={{ modifiers: ["cmd", "shift"], key: "h" }}
        onAction={() => cleanup.setSkip(name, true)}
      />
    );

  const fileActions = (path?: string) =>
    path && (
      <ActionPanel.Section>
        <Action.ShowInFinder path={path} shortcut={Keyboard.Shortcut.Common.Open} />
        <Action.CopyToClipboard title="Copy Path" content={path} shortcut={Keyboard.Shortcut.Common.CopyPath} />
      </ActionPanel.Section>
    );

  const fixPermissions = (keg: BlockedKeg) =>
    ready && (
      <ActionPanel.Section>
        <Action.Push
          title="Fix Permissions"
          icon={Icon.Hammer}
          target={
            <FixKeg kegs={fixGroup(keg, blocked)} exclusively={cleanup.exclusively} onChanged={() => rescan(true)} />
          }
        />
      </ActionPanel.Section>
    );

  const blockedRow = (keg: BlockedKeg) => (
    <List.Item
      key={keg.path}
      id={keg.path}
      icon={BLOCKED_ICON}
      title={keg.name}
      subtitle={keg.version}
      accessories={[
        { tag: { value: keg.ownedByRoot ? "Owned by root" : "No permission", color: Color.Red } },
        { text: keg.size },
      ]}
      actions={
        <ActionPanel>
          {fixPermissions(keg)}
          {fileActions(keg.path)}
          <ActionPanel.Section>
            {cleanUpAll}
            {skipAction(keg.name)}
            {copyLogs}
            {refresh}
          </ActionPanel.Section>
        </ActionPanel>
      }
    />
  );

  /** Nothing wrong with this one, but brew exempts a formula with all its versions. */
  const waitingRow = (item: CleanupItem) => {
    const keg = blocked.find((each) => each.name === item.name);
    return (
      <List.Item
        key={`waiting:${item.id}`}
        icon={PENDING_ICON}
        title={item.name}
        subtitle={item.version ?? item.detail}
        accessories={[
          { tag: { value: `Waiting for ${keg?.version ?? "permission"} fix`, color: STATUS_COLOR.attention } },
          { text: item.size },
        ]}
        actions={
          <ActionPanel>
            {keg && fixPermissions(keg)}
            {fileActions(item.path)}
            <ActionPanel.Section>
              {cleanUpAll}
              {skipAction(item.name)}
              {copyLogs}
              {refresh}
            </ActionPanel.Section>
          </ActionPanel>
        }
      />
    );
  };

  const skippedRow = (skip: CleanupSkip) => (
    <List.Item
      key={`skipped:${skip.path}`}
      icon={WARNING_ICON}
      title={skip.name}
      subtitle={skip.version}
      accessories={[{ tag: { value: skip.reason, color: STATUS_COLOR.attention } }]}
      actions={
        <ActionPanel>
          <ActionPanel.Section>
            {skip.needsUpgrade && !cleanup.upgrading && (
              <Action title={`Upgrade ${skip.name}`} icon={Icon.ArrowUpCircle} onAction={() => cleanup.upgrade(skip)} />
            )}
          </ActionPanel.Section>
          {fileActions(skip.path)}
          <ActionPanel.Section>
            {copyLogs}
            {refresh}
          </ActionPanel.Section>
        </ActionPanel>
      }
    />
  );

  const skippedByYouRow = (name: string) => (
    <List.Item
      key={`skip:${name}`}
      icon={SKIPPED_ICON}
      title={name}
      subtitle="Old versions are kept"
      accessories={
        // Set in a brew.env file, the variable replaces ours and brew still lists it.
        data?.items.some((item) => item.kind === "keg" && item.name === name)
          ? [{ tag: { value: "Overridden by brew.env", color: STATUS_COLOR.attention } }]
          : []
      }
      actions={
        <ActionPanel>
          {ready && (
            <Action
              title={`Stop Skipping ${name}`}
              icon={Icon.PlusCircle}
              onAction={() => cleanup.setSkip(name, false)}
            />
          )}
          {refresh}
        </ActionPanel>
      }
    />
  );

  const itemRow = (
    item: CleanupItem,
    icon: List.Item.Props["icon"],
    status?: string,
    actions?: ActionPanel.Props["children"],
  ) => (
    <List.Item
      key={item.id}
      id={item.id}
      icon={icon}
      title={item.name}
      subtitle={[item.version ?? item.detail, item.label].filter(Boolean).join(" · ")}
      accessories={[{ text: status ?? item.size }]}
      actions={<ActionPanel>{actions}</ActionPanel>}
    />
  );

  const reviewRow = (item: CleanupItem) =>
    itemRow(
      item,
      PENDING_ICON,
      undefined,
      <>
        <ActionPanel.Section>{cleanUpAll}</ActionPanel.Section>
        {/* Second, under ⌘⏎, goes an action that changes nothing. A dependency brew would autoremove has no path. */}
        {fileActions(item.path) || (
          <ActionPanel.Section>
            <Action.CopyToClipboard title="Copy Name" content={item.name} />
          </ActionPanel.Section>
        )}
        <ActionPanel.Section title="Clean up">
          {ready &&
            (item.kind === "keg" || item.kind === "download") &&
            !blocked.some((keg) => keg.name === item.name) &&
            !data?.skips.includes(item.name) && (
              <Action
                title={`Clean up ${item.name} Only…`}
                icon={Icon.Trash}
                style={Action.Style.Destructive}
                onAction={() => cleanup.cleanUp(item.name)}
              />
            )}
          {runInTerminal}
        </ActionPanel.Section>
        <ActionPanel.Section>
          {(item.kind === "keg" || item.kind === "dependency") && skipAction(item.name)}
          {otherMode}
          {refresh}
        </ActionPanel.Section>
      </>,
    );

  const runningRow = (item: CleanupItem) => {
    const [icon, status] =
      run?.started[run.started.length - 1] === item.id
        ? [IN_PROGRESS_ICON, "Cleaning up…"]
        : run?.removed.includes(item.id)
          ? [UP_TO_DATE_ICON, "Cleaned up"]
          : [PENDING_ICON, undefined];
    return itemRow(
      item,
      icon,
      status,
      <Action title="Cancel Cleanup" icon={Icon.XMarkCircle} onAction={cleanup.cancel} />,
    );
  };

  const removedRow = (item: CleanupItem) =>
    itemRow(
      item,
      UP_TO_DATE_ICON,
      undefined,
      <>
        <Action title="Done" icon={Icon.Check} onAction={() => popToRoot()} />
        {copyLogs}
        {refresh}
      </>,
    );

  const sections = (items: CleanupItem[], row: (item: CleanupItem) => React.JSX.Element) =>
    SECTIONS.map(({ kind, title }) => {
      const rows = items.filter((item) => item.kind === kind).sort(bySize);
      return (
        rows.length > 0 && (
          <List.Section key={kind} title={title} subtitle={String(rows.length)}>
            {rows.map(row)}
          </List.Section>
        )
      );
    });

  // The preferred choice comes first: Raycast reports the FIRST item on mount,
  // whatever `value` says, which would otherwise switch modes by itself.
  const modes = [
    <List.Dropdown.Item key="old" value="old" title="Outdated" />,
    <List.Dropdown.Item key="all" value="all" title="Outdated + All Downloads and Logs" />,
  ];

  return (
    <List
      isLoading={isLoading}
      filtering
      onSearchTextChange={setSearchText}
      searchBarPlaceholder="Search items to clean up"
      searchBarAccessory={
        <List.Dropdown
          tooltip="What to clean up"
          value={pruneAll ? "all" : "old"}
          onChange={(value) => {
            const next = value === "all";
            if (run || next === pruneAll) return; // a run keeps the choice it started with
            if (outcome) rescan(); // batched with the next line, so this is one scan
            setPruneAll(next);
          }}
        >
          {preferences.withoutThreshold ? modes.reverse() : modes}
        </List.Dropdown>
      }
    >
      {error && isBrewLockError(error) ? (
        <List.EmptyView
          icon={ERROR_ICON}
          title="Homebrew Is Busy"
          description="Try again when the other Homebrew process finishes."
          actions={
            <ActionPanel>
              <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={() => rescan()} />
            </ActionPanel>
          }
        />
      ) : isLoading && !data ? (
        <List.EmptyView
          title="Checking Homebrew…"
          description="Looking for old versions, unused dependencies, outdated downloads and logs."
        />
      ) : searchText ? (
        <List.EmptyView title={`No Items Match “${searchText}”`} description="Try a package name." />
      ) : (
        <List.EmptyView
          icon={UP_TO_DATE_ICON}
          title="Nothing to Clean Up"
          description="Homebrew found no old versions, unused dependencies, outdated downloads or logs."
          actions={
            <ActionPanel>
              {otherMode}
              {refresh}
            </ActionPanel>
          }
        />
      )}

      {run ? (
        sections(run.items, runningRow)
      ) : (
        <>
          {blocked.length > 0 && (
            <List.Section title="Needs Permission" subtitle={String(blocked.length + waiting.length)}>
              {blocked.map(blockedRow)}
              {waiting.map(waitingRow)}
            </List.Section>
          )}
          {outcome && outcome.failed.length > 0 && (
            <List.Section title="Couldn't Clean Up" subtitle={String(outcome.failed.length)}>
              {outcome.failed.map((item) =>
                itemRow(
                  item,
                  ERROR_ICON,
                  undefined,
                  <>
                    {fileActions(item.path)}
                    <ActionPanel.Section>
                      {copyLogs}
                      {refresh}
                    </ActionPanel.Section>
                  </>,
                ),
              )}
            </List.Section>
          )}
          {skipped.length > 0 && (
            <List.Section title="Skipped by Homebrew" subtitle={String(skipped.length)}>
              {skipped.map(skippedRow)}
            </List.Section>
          )}
          {outcome ? (
            <List.Section title="Cleaned Up" subtitle={String(outcome.removed.length)}>
              {[...outcome.removed].sort(bySize).map(removedRow)}
            </List.Section>
          ) : (
            <>
              {sections(plan?.items ?? [], reviewRow)}
              {data && data.skips.length > 0 && (
                <List.Section title="Skipped by You" subtitle={String(data.skips.length)}>
                  {data.skips.map(skippedByYouRow)}
                </List.Section>
              )}
            </>
          )}
        </>
      )}
    </List>
  );
}
