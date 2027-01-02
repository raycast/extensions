import { Action, ActionPanel, Color, Icon, Image, Keyboard, List } from "@raycast/api";
import { ReactNode } from "react";
import { OpenWithRule } from "../core/config";
import { LaunchAction, LaunchActionKind, launchContext, LaunchEnvironment } from "../core/launch/model";
import { planActions } from "../core/launch/planner";
import { ItemView } from "../core/present";
import { openConfigFile } from "./grove";
import { runAction } from "./run";
import { Grove } from "./useGrove";

const windows = process.platform === "win32";

/** ⌘⇧key on macOS, Ctrl+Shift+key on Windows. */
export function shortcut(key: Keyboard.KeyEquivalent): Keyboard.Shortcut {
  return { macOS: { modifiers: ["cmd", "shift"], key }, Windows: { modifiers: ["ctrl", "shift"], key } };
}

const ICONS: Record<LaunchActionKind, Image.ImageLike> = {
  open: Icon.ArrowRight,
  rule: Icon.Bolt,
  visualStudio: Icon.Code,
  rider: Icon.Code,
  explorer: Icon.Finder,
  terminal: Icon.Terminal,
  vsCode: Icon.CodeBlock,
  runAsAdmin: Icon.Shield,
  copyPath: Icon.Clipboard,
  copyBranch: Icon.CopyClipboard,
};

const SHORTCUTS: Partial<Record<LaunchActionKind, Keyboard.Shortcut>> = {
  explorer: shortcut("e"),
  terminal: shortcut("t"),
  vsCode: shortcut("v"),
  copyPath: Keyboard.Shortcut.Common.CopyPath,
  copyBranch: shortcut("b"),
  runAsAdmin: shortcut("a"),
};

/** One search result: name, location, and a tag for the main checkout or a linked worktree. */
export function ItemRow(props: {
  view: ItemView;
  rules: readonly OpenWithRule[];
  environment: LaunchEnvironment;
  common: ReactNode;
  /** Instead of the search title and subtitle, e.g. when browsing one worktree. */
  title?: string;
  subtitle?: string;
  keywords?: string[];
  /** The main/worktree tag; off where every row is in the same worktree. */
  showLocation?: boolean;
}) {
  const { view } = props;
  const title = props.title ?? view.title;
  const actions = planActions(launchContext(view.item, view.location), props.rules, props.environment);
  return (
    <List.Item
      id={view.item.path}
      title={title}
      subtitle={props.subtitle ?? view.subtitle}
      keywords={props.keywords}
      icon={{ fileIcon: view.item.path }}
      accessories={accessories(view, props.showLocation ?? true)}
      actions={
        <ActionPanel title={title}>
          <ActionPanel.Section>
            {actions.map((action, i) => (
              <PlannedAction key={i} action={action} />
            ))}
          </ActionPanel.Section>
          <ActionPanel.Section>
            <Action.ShowInFinder
              title={windows ? "Show in Explorer" : "Show in Finder"}
              path={view.item.path}
              shortcut={shortcut("r")}
            />
          </ActionPanel.Section>
          {props.common}
        </ActionPanel>
      }
    />
  );
}

export function PlannedAction({ action }: { action: LaunchAction }) {
  const icon = ICONS[action.kind];
  const shortcut = SHORTCUTS[action.kind];
  if (action.copyText !== undefined) {
    return <Action.CopyToClipboard title={action.title} icon={icon} content={action.copyText} shortcut={shortcut} />;
  }
  return <Action title={action.title} icon={icon} shortcut={shortcut} onAction={() => runAction(action)} />;
}

function accessories(view: ItemView, showLocation: boolean): List.Item.Accessory[] {
  const result: List.Item.Accessory[] = [];
  if (view.item.source === "vsRecent") {
    result.push({ icon: Icon.Clock, tooltip: "In Visual Studio's recent list" });
  }
  const repo = view.location?.repoName;
  if (!showLocation) {
    return result;
  }
  if (view.locationTag === "main") {
    result.push({ tag: { value: "main", color: Color.Green }, tooltip: `The main checkout of ${repo}` });
  } else if (view.locationTag === "worktree") {
    result.push({ tag: { value: "worktree", color: Color.Blue }, tooltip: `A linked worktree of ${repo}` });
  }
  return result;
}

/** Refresh and Edit Catalog, under every item's own actions. */
export function CommonActions({ onRescan }: { onRescan: () => void }) {
  return (
    <ActionPanel.Section>
      <Action
        title="Refresh Index"
        icon={Icon.ArrowClockwise}
        shortcut={Keyboard.Shortcut.Common.Refresh}
        onAction={onRescan}
      />
      <Action
        title="Edit Catalog"
        icon={Icon.Pencil}
        shortcut={Keyboard.Shortcut.Common.Edit}
        onAction={() => void openConfigFile()}
      />
    </ActionPanel.Section>
  );
}

/** grove.json's problems, one row each. */
export function ProblemsSection({ problems, common }: { problems: string[]; common: ReactNode }) {
  if (problems.length === 0) {
    return null;
  }
  return (
    <List.Section title="grove.json has problems">
      {problems.map((problem, i) => (
        <List.Item
          key={`problem-${i}`}
          id={`problem-${i}`}
          icon={{ source: Icon.Warning, tintColor: Color.Orange }}
          title={problem}
          actions={
            <ActionPanel>
              <Action title="Edit Catalog" icon={Icon.Pencil} onAction={() => void openConfigFile()} />
              <Action.CopyToClipboard title="Copy Problem" content={problem} />
              {common}
            </ActionPanel>
          }
        />
      ))}
    </List.Section>
  );
}

/** What an empty list says: indexing, no index, an empty catalog, or no matches. */
export function GroveEmptyView({ grove, noMatches, common }: { grove: Grove; noMatches: string; common: ReactNode }) {
  const actions = (
    <ActionPanel>
      <Action title="Edit Catalog" icon={Icon.Pencil} onAction={() => void openConfigFile()} />
      {common}
    </ActionPanel>
  );
  if (grove.snapshot === null) {
    return grove.isLoading ? (
      <List.EmptyView
        icon={Icon.Tree}
        title="Indexing your catalog…"
        description="The first scan can take a little while."
        actions={actions}
      />
    ) : (
      <List.EmptyView
        icon={Icon.Warning}
        title="There is no index yet"
        description="Fix grove.json, then refresh."
        actions={actions}
      />
    );
  }
  if (grove.snapshot.items.length === 0) {
    return (
      <List.EmptyView
        icon={Icon.Tree}
        title="Nothing in your catalog yet"
        description="Add folders and file patterns to grove.json."
        actions={actions}
      />
    );
  }
  return <List.EmptyView icon={Icon.MagnifyingGlass} title={noMatches} actions={actions} />;
}
