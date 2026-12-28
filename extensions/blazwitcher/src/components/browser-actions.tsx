import {
  Action,
  ActionPanel,
  Clipboard,
  Icon,
  Toast,
  closeMainWindow,
  openExtensionPreferences,
  showToast,
} from "@raycast/api";
import {
  executeResultAction,
  resultActions,
  type CapturedContext,
  type ResultActionKind,
} from "../actions";
import {
  describeError,
  navigateTo,
  openCapturedUrl,
  showEgoLite,
} from "../browser/chrome";
import { browserDefinition } from "../browser/registry";
import type { useShortcuts } from "../hooks/use-shortcuts";
import { raycastShortcut } from "../shortcuts";
import type { BrowserEntry, Scope, SearchScope } from "../types";
import { ShortcutSettings } from "./shortcut-settings";

const icons: Record<ResultActionKind, Icon> = {
  open: Icon.ArrowRight,
  newTab: Icon.Plus,
  here: Icon.ArrowRightCircle,
  copy: Icon.Clipboard,
};
const scopes: Scope[] = ["all", "tab", "bookmark", "history"];

export function BrowserActions({
  entry,
  resolve,
  captured,
  shortcuts,
  scope,
  selectScope,
  browseSpace,
  previewActions,
  spacesAvailable = false,
  browserFilterAvailable = false,
  recheckTabs,
  children,
}: {
  entry?: BrowserEntry;
  resolve: () => BrowserEntry;
  captured?: CapturedContext;
  shortcuts: ReturnType<typeof useShortcuts>;
  scope: SearchScope;
  selectScope: (scope: SearchScope) => void;
  browseSpace: (spaceId: number) => void;
  spacesAvailable?: boolean;
  browserFilterAvailable?: boolean;
  previewActions?: ActionPanel.Section.Props["children"];
  recheckTabs?: () => Promise<void>;
  children?: ActionPanel.Section.Props["children"];
}) {
  const executeSpace = async (copy: boolean) => {
    try {
      const space = resolve();
      if (
        space.browserId !== "egolite" ||
        space.spaceId === undefined ||
        space.tabId
      )
        throw new Error("INVALID_TARGET");
      if (!copy && space.spaceTabCount) {
        browseSpace(space.spaceId);
        return;
      }
      if (copy && space.spaceName) {
        await Clipboard.copy(space.spaceName);
        await showToast({
          style: Toast.Style.Success,
          title: "Space Name Copied",
        });
      } else {
        await showEgoLite();
        await closeMainWindow();
      }
    } catch {
      await showToast({
        style: Toast.Style.Failure,
        title: copy ? "Could Not Copy Space Name" : "Could Not Show ego lite",
        message: "Reopen the search and try again.",
      });
    }
  };
  const execute = async (kind: ResultActionKind) => {
    try {
      if (!captured) throw new Error("INVALID_TARGET");
      await executeResultAction(kind, resolve, captured, {
        open: navigateTo,
        openUrl: (url, mode, target) =>
          openCapturedUrl(url, mode, target, entry?.browserId),
        copy: (url) =>
          Clipboard.copy(
            url,
            entry?.incognito ? { concealed: true } : undefined,
          ),
      });
      if (kind === "copy")
        await showToast({ style: Toast.Style.Success, title: "URL Copied" });
      else await closeMainWindow();
    } catch (error) {
      await showToast({
        style: Toast.Style.Failure,
        title: kind === "copy" ? "Could Not Copy URL" : "Could Not Open Page",
        message:
          error instanceof Error && error.message.includes("Results changed")
            ? error.message
            : describeError(error, entry?.browserId),
      });
    }
  };
  return (
    <ActionPanel>
      {entry && (
        <ActionPanel.Section>
          {entry.spaceId !== undefined && !entry.tabId ? (
            <>
              <Action
                title={
                  entry.spaceTabCount
                    ? "Search Tabs in This Space"
                    : `Show ${browserDefinition("egolite").name}, Then Press ⌥S to Choose This Space`
                }
                icon={Icon.AppWindow}
                onAction={() => executeSpace(false)}
              />
              {entry.spaceName && (
                <Action
                  title="Copy Space Name"
                  icon={Icon.Clipboard}
                  shortcut={raycastShortcut(shortcuts.bindings.copy)}
                  onAction={() => executeSpace(true)}
                />
              )}
            </>
          ) : (
            resultActions(entry.source, entry.browserId).map((action) => (
              <Action
                key={action.id}
                title={action.title}
                icon={icons[action.kind]}
                shortcut={raycastShortcut(shortcuts.bindings[action.id])}
                onAction={() => execute(action.kind)}
              />
            ))
          )}
          {previewActions}
        </ActionPanel.Section>
      )}
      {recheckTabs && (
        <ActionPanel.Section>
          <Action
            title="Recheck Tab Access"
            icon={Icon.ArrowClockwise}
            onAction={recheckTabs}
          />
        </ActionPanel.Section>
      )}
      <ActionPanel.Section title="Search Sources">
        {scopes.map((target) => (
          <Action
            key={target}
            title={`Search ${{ all: "All Sources", tab: spacesAvailable ? "Tabs and Spaces" : "Open Tabs", bookmark: "Bookmarks", history: "History" }[target]}`}
            icon={scope === target ? Icon.Checkmark : Icon.MagnifyingGlass}
            shortcut={raycastShortcut(shortcuts.bindings[`source.${target}`])}
            onAction={() => selectScope(target)}
          />
        ))}
        {spacesAvailable && (
          <Action
            title={`Search ${browserDefinition("egolite").name} Spaces`}
            icon={scope === "space" ? Icon.Checkmark : Icon.Layers}
            shortcut={raycastShortcut(shortcuts.bindings["source.space"])}
            onAction={() => selectScope("space")}
          />
        )}
      </ActionPanel.Section>
      <ActionPanel.Section>
        {shortcuts.ready && (
          <Action.Push
            title="Shortcut Settings"
            icon={Icon.Keyboard}
            target={
              <ShortcutSettings
                detailAvailable={Boolean(previewActions)}
                spacesAvailable={spacesAvailable}
                browserFilterAvailable={browserFilterAvailable}
                overrides={shortcuts.overrides}
                error={shortcuts.error}
                onSave={shortcuts.save}
              />
            }
          />
        )}
        {!entry && previewActions}
        {children}
        <Action
          title="Extension Preferences"
          icon={Icon.Gear}
          onAction={openExtensionPreferences}
        />
      </ActionPanel.Section>
    </ActionPanel>
  );
}
