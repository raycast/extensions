import { Action, ActionPanel, Icon, Keyboard } from "@raycast/api";
import { dirname } from "node:path";
import { cdCommand, runInITerm } from "./launchers";
import {
  TabPosition,
  focusInFolmatic,
  isDirectory,
  openInFolmatic,
  revealInFolmatic,
  showInFolmatic,
} from "./folmatic";

/*
 * Action sets shared by the Folmatic lists, so every list uses the same
 * shortcuts: ↵ open, ⌘↵ new tab, ⌘⇧↵ new window, ⌘T app terminal,
 * ⌘⇧T iTerm, ⌘⇧F reveal, ⌘⇧C copy path.
 */

const shortcuts = {
  newTab: { modifiers: ["cmd"], key: "return" },
  newWindow: { modifiers: ["cmd", "shift"], key: "return" },
  terminal: { modifiers: ["cmd"], key: "t" },
  iTerm: { modifiers: ["cmd", "shift"], key: "t" },
  reveal: { modifiers: ["cmd", "shift"], key: "f" },
} satisfies Record<string, Keyboard.Shortcut>;

/**
 * Actions for a folder. `switchToTab` makes ↵ jump to the tab already showing
 * it (`tab` pins the exact window/pane/tab from state.yaml); "Open in New Tab"
 * stays second so it keeps ⌘↵.
 */
export function FolderActions({
  path,
  switchToTab = false,
  tab,
}: {
  path: string;
  switchToTab?: boolean;
  tab?: TabPosition;
}) {
  const open = (
    <Action
      key="open"
      title="Open in Folmatic"
      icon={Icon.Folder}
      onAction={() => showInFolmatic(path)}
    />
  );
  const newTab = (
    <Action
      key="new-tab"
      title="Open in New Tab"
      icon={Icon.Plus}
      shortcut={shortcuts.newTab}
      onAction={() => showInFolmatic(path, "tab")}
    />
  );
  return (
    <>
      <ActionPanel.Section>
        {switchToTab
          ? [
              <Action
                key="switch"
                title="Switch to Tab"
                icon={Icon.ArrowRight}
                onAction={() => focusInFolmatic(path, tab)}
              />,
              newTab,
              open,
            ]
          : [open, newTab]}
        <Action
          title="Open in New Window"
          icon={Icon.AppWindow}
          shortcut={shortcuts.newWindow}
          onAction={() => showInFolmatic(path, "window")}
        />
        <Action
          title="Reveal in Folmatic"
          icon={Icon.Eye}
          shortcut={shortcuts.reveal}
          onAction={() => revealInFolmatic(path)}
        />
      </ActionPanel.Section>
      <TerminalAndCopyActions folder={path} path={path} />
    </>
  );
}

/** Actions for a file: open it (↵) and show it selected in Folmatic (⌘↵), or the reverse. */
export function FileActions({
  path,
  revealFirst = false,
}: {
  path: string;
  revealFirst?: boolean;
}) {
  const second = { modifiers: ["cmd"], key: "return" } as Keyboard.Shortcut;
  const open = (
    <Action.Open
      key="open"
      title="Open"
      target={path}
      shortcut={revealFirst ? second : undefined}
    />
  );
  const reveal = (
    <Action
      key="reveal"
      title="Reveal in Folmatic"
      icon={Icon.Eye}
      shortcut={revealFirst ? undefined : second}
      onAction={() => revealInFolmatic(path)}
    />
  );
  return (
    <>
      <ActionPanel.Section>
        {revealFirst ? [reveal, open] : [open, reveal]}
        <Action.OpenWith
          path={path}
          shortcut={Keyboard.Shortcut.Common.OpenWith}
        />
        <Action.ToggleQuickLook />
      </ActionPanel.Section>
      <TerminalAndCopyActions folder={dirname(path)} path={path} />
    </>
  );
}

/** Folder or file actions, depending on what `path` is on disk. */
export function PathActions({ path }: { path: string }) {
  return isDirectory(path) ? (
    <FolderActions path={path} />
  ) : (
    <FileActions path={path} />
  );
}

function TerminalAndCopyActions({
  folder,
  path,
}: {
  folder: string;
  path: string;
}) {
  return (
    <ActionPanel.Section>
      <Action
        title="Open in Folmatic's Terminal"
        icon={Icon.Terminal}
        shortcut={shortcuts.terminal}
        onAction={() => openInFolmatic("terminal", { path: folder })}
      />
      <Action
        title="Open in iTerm Tab"
        icon={Icon.Terminal}
        shortcut={shortcuts.iTerm}
        onAction={() => runInITerm(cdCommand(folder))}
      />
      <Action.CopyToClipboard
        title="Copy Path"
        content={path}
        shortcut={Keyboard.Shortcut.Common.Copy}
      />
    </ActionPanel.Section>
  );
}
