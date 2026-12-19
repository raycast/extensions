import { DIA_APPLICATION, isWindows } from "../platform";
import {
  Action,
  ActionPanel,
  closeMainWindow,
  Color,
  getPreferenceValues,
  Icon,
  Image,
  Keyboard,
  List,
} from "@raycast/api";
import { getFavicon, showFailureToast } from "@raycast/utils";
import { closeTab, focusSpace, focusTab, TabNotFoundError, type Tab } from "../dia";
import { getSearchActionTitle, getSearchEngine, getSearchUrl } from "../search-engines";
import { getAccessories, getSubtitle, type SpaceLabel } from "../utils";

interface TabListItemProps {
  tab: Tab;
  searchText?: string;
  onTabAction?: () => void;
  mutateTabs?: (
    update: Promise<unknown>,
    options: {
      optimisticUpdate: (data: Tab[] | undefined) => Tab[] | undefined;
      rollbackOnError: boolean;
      shouldRevalidateAfter: boolean;
    },
  ) => Promise<unknown>;
  /** Color of the tab's space; when set, the row shows the space as `spaceLabel` in that color. */
  spaceTint?: Color.ColorLike;
  spaceLabel?: SpaceLabel;
  /** Spaces the tab's window can switch to, in Dia's order. */
  switchSpaces?: Array<{ name: string; tint: Color.ColorLike }>;
}

export function TabListItem({
  tab,
  searchText,
  onTabAction,
  mutateTabs,
  spaceTint,
  spaceLabel,
  switchSpaces,
}: TabListItemProps) {
  const { defaultTabAction } = getPreferenceValues<Preferences.Search>();
  const searchEngine = searchText ? getSearchEngine() : undefined;

  const focusAction = (
    <Action
      icon={Icon.ArrowRight}
      title="Focus Existing Tab"
      shortcut={defaultTabAction === "focus" ? undefined : { modifiers: ["cmd"], key: "return" }}
      onAction={async () => {
        try {
          await focusTab(tab);
          await closeMainWindow();
          if (!isWindows) onTabAction?.();
        } catch (error) {
          if (error instanceof TabNotFoundError) onTabAction?.();
          await showFailureToast(error, {
            title: "Failed focusing tab",
          });
        }
      }}
    />
  );

  const openAction = tab.url ? (
    <Action.Open
      icon={Icon.Globe}
      title="Open in New Tab"
      target={tab.url}
      application={DIA_APPLICATION}
      shortcut={defaultTabAction === "open" ? undefined : { modifiers: ["cmd"], key: "return" }}
      onOpen={() => {
        onTabAction?.();
      }}
    />
  ) : null;

  const primaryAction = defaultTabAction === "focus" ? focusAction : openAction;
  const secondaryAction = defaultTabAction === "focus" ? openAction : focusAction;

  return (
    <List.Item
      icon={tab.url ? getFavicon(tab.url, { mask: Image.Mask.Circle }) : Icon.Globe}
      title={tab.title}
      keywords={tab.url ? [tab.url] : undefined}
      subtitle={tab.url ? { value: getSubtitle(tab.url), tooltip: tab.url } : undefined}
      accessories={getAccessories(tab, { spaceTint, spaceLabel })}
      actions={
        <ActionPanel>
          {primaryAction}
          {secondaryAction}
          {searchText && (
            <Action.OpenInBrowser
              title={getSearchActionTitle(searchEngine)}
              url={getSearchUrl(searchText, searchEngine)}
              icon={Icon.MagnifyingGlass}
              shortcut={{
                macOS: { modifiers: ["cmd", "shift"], key: "return" },
                Windows: { modifiers: ["ctrl", "shift"], key: "return" },
              }}
              onOpen={() => {
                onTabAction?.();
              }}
            />
          )}
          {switchSpaces && switchSpaces.length > 0 && (
            <ActionPanel.Section>
              {switchSpaces.map((space) => (
                <Action
                  key={space.name}
                  icon={{ source: Icon.CircleFilled, tintColor: space.tint }}
                  title={`Switch to Space ${space.name}`}
                  onAction={async () => {
                    try {
                      await focusSpace(space.name, tab.windowId);
                      await closeMainWindow();
                      if (!isWindows) onTabAction?.();
                    } catch (error) {
                      await showFailureToast(error, { title: `Failed switching to space ${space.name}` });
                    }
                  }}
                />
              ))}
            </ActionPanel.Section>
          )}
          <ActionPanel.Section>
            <Action
              icon={Icon.XMarkCircle}
              title="Close Tab"
              style={Action.Style.Destructive}
              shortcut={{
                macOS: { modifiers: ["cmd", "shift"], key: "w" },
                Windows: { modifiers: ["ctrl", "shift"], key: "w" },
              }}
              onAction={async () => {
                try {
                  if (mutateTabs) {
                    // Optimistically drop the row so rapid-fire closes stay snappy;
                    // roll back and refetch only if the browser rejects the close.
                    await mutateTabs(closeTab(tab), {
                      optimisticUpdate: (data) =>
                        data?.filter(
                          (t) => !(t.windowId === tab.windowId && t.space === tab.space && t.tabId === tab.tabId),
                        ),
                      rollbackOnError: true,
                      shouldRevalidateAfter: false,
                    });
                  } else {
                    await closeTab(tab);
                    onTabAction?.();
                  }
                } catch (error) {
                  if (error instanceof TabNotFoundError) {
                    // Tab is already gone or its IDs are stale — refetch to reconcile the list.
                    onTabAction?.();
                  } else {
                    await showFailureToast(error, { title: "Failed closing tab" });
                  }
                }
              }}
            />
          </ActionPanel.Section>
          <ActionPanel.Section>
            {tab.url && (
              <>
                <Action.CopyToClipboard content={tab.url} title="Copy URL" shortcut={Keyboard.Shortcut.Common.Copy} />
                <Action.CopyToClipboard
                  content={{ html: `<a href="${tab.url}">${tab.title || "Untitled"}</a>` }}
                  title="Copy Formatted URL"
                  shortcut={Keyboard.Shortcut.Common.CopyPath}
                />
              </>
            )}
            <Action.CopyToClipboard
              content={tab.title || "Untitled"}
              title="Copy Title"
              shortcut={Keyboard.Shortcut.Common.CopyName}
            />
            {tab.url && (
              <Action.CopyToClipboard content={`[${tab.title || "Untitled"}](${tab.url})`} title="Copy as Markdown" />
            )}
          </ActionPanel.Section>
        </ActionPanel>
      }
    />
  );
}
