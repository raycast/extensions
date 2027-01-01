import { Action, ActionPanel, getPreferenceValues, Icon, Keyboard, openCommandPreferences } from "@raycast/api";
import { Fragment } from "react";
import { openNewTab } from "../actions";
import { HistoryEntry, SupportedBrowsers } from "../interfaces";
import { isAvailableOnPlatform } from "../util";

const openInShortcut = (key: Keyboard.KeyEquivalent, ...extraModifiers: "shift"[]): Keyboard.Shortcut => ({
  macOS: { modifiers: ["cmd", ...extraModifiers], key },
  Windows: { modifiers: ["alt", ...extraModifiers], key },
});

export class BrowserHistoryActions {
  public static HistoryItem = HistoryItemAction;
  public static OpenPreferences = ActionOpenPreferences;
}

function HistoryItemAction({ entry: { url, browser } }: { entry: HistoryEntry }) {
  const { defaultBrowser } = getPreferenceValues<Preferences.SearchHistory>();
  const actions = {
    [SupportedBrowsers.Chrome]: (
      <Action
        title={"Open in Chrome"}
        icon={"chrome-logo.png"}
        shortcut={openInShortcut("c")}
        onAction={() => openNewTab(SupportedBrowsers.Chrome, url)}
      />
    ),
    [SupportedBrowsers.Firefox]: (
      <Action
        title={"Open in Firefox"}
        icon={"firefox-logo.png"}
        shortcut={openInShortcut("f")}
        onAction={() => openNewTab(SupportedBrowsers.Firefox, url)}
      />
    ),
    [SupportedBrowsers.Safari]: (
      <Action
        title={"Open in Safari"}
        icon={"safari-logo.png"}
        shortcut={openInShortcut("s")}
        onAction={() => openNewTab(SupportedBrowsers.Safari, url)}
      />
    ),
    [SupportedBrowsers.Edge]: (
      <Action
        title={"Open in Edge"}
        icon={"edge-logo.png"}
        shortcut={openInShortcut("e")}
        onAction={() => openNewTab(SupportedBrowsers.Edge, url)}
      />
    ),
    [SupportedBrowsers.Brave]: (
      <Action
        title={"Open in Brave"}
        icon={"brave-logo.png"}
        shortcut={openInShortcut("b")}
        onAction={() => openNewTab(SupportedBrowsers.Brave, url)}
      />
    ),
    [SupportedBrowsers.Vivaldi]: (
      <Action
        title={"Open in Vivaldi"}
        icon={"vivaldi-logo.png"}
        shortcut={openInShortcut("v")}
        onAction={() => openNewTab(SupportedBrowsers.Vivaldi, url)}
      />
    ),
    [SupportedBrowsers.Arc]: (
      <Action
        title={"Open in Arc"}
        icon={"arc-logo.svg"}
        shortcut={openInShortcut("a", "shift")}
        onAction={() => openNewTab(SupportedBrowsers.Arc, url)}
      />
    ),
    [SupportedBrowsers.Opera]: (
      <Action
        title={"Open in Opera"}
        icon={"opera-logo.png"}
        shortcut={openInShortcut("o")}
        onAction={() => openNewTab(SupportedBrowsers.Opera, url)}
      />
    ),
    [SupportedBrowsers.Iridium]: (
      <Action
        title={"Open in Iridium"}
        icon={"iridium-logo.png"}
        shortcut={openInShortcut("i")}
        onAction={() => openNewTab(SupportedBrowsers.Iridium, url)}
      />
    ),
    [SupportedBrowsers.Orion]: (
      <Action
        title={"Open in Orion"}
        icon={"orion-logo.png"}
        shortcut={openInShortcut("r")}
        onAction={() => openNewTab(SupportedBrowsers.Orion, url)}
      />
    ),
    [SupportedBrowsers.Sidekick]: (
      <Action
        title={"Open in Sidekick"}
        icon={"sidekick-logo.png"}
        shortcut={openInShortcut("s", "shift")}
        onAction={() => openNewTab(SupportedBrowsers.Sidekick, url)}
      />
    ),
    [SupportedBrowsers.Dia]: (
      <Action
        title={"Open in Dia"}
        icon={"dia-logo.png"}
        shortcut={openInShortcut("d")}
        onAction={() => openNewTab(SupportedBrowsers.Dia, url)}
      />
    ),
    [SupportedBrowsers.Helium]: (
      <Action
        title={"Open in Helium"}
        icon={"helium-logo.svg"}
        shortcut={openInShortcut("h", "shift")}
        onAction={() => openNewTab(SupportedBrowsers.Helium, url)}
      />
    ),
    [SupportedBrowsers.Comet]: (
      <Action
        title={"Open in Comet"}
        icon={"comet-logo.png"}
        shortcut={openInShortcut("m", "shift")}
        onAction={() => openNewTab(SupportedBrowsers.Comet, url)}
      />
    ),
    [SupportedBrowsers.ChatGPTAtlas]: (
      <Action
        title={"Open in Chatgpt Atlas"}
        icon={"chatgpt-atlas-logo.png"}
        shortcut={openInShortcut("g")}
        onAction={() => openNewTab(SupportedBrowsers.ChatGPTAtlas, url)}
      />
    ),
    [SupportedBrowsers.Zen]: (
      <Action
        title={"Open in Zen"}
        icon={"zen-logo.png"}
        shortcut={openInShortcut("z", "shift")}
        onAction={() => openNewTab(SupportedBrowsers.Zen, url)}
      />
    ),
    [SupportedBrowsers.Roar]: (
      <Action
        title={"Open in Roar"}
        icon={"roar-logo.svg"}
        shortcut={openInShortcut("r", "shift")}
        onAction={() => openNewTab(SupportedBrowsers.Roar, url)}
      />
    ),
  };
  const isDefaultAvailable =
    defaultBrowser === "Originator" || isAvailableOnPlatform(defaultBrowser as SupportedBrowsers);
  return (
    <ActionPanel>
      {defaultBrowser && defaultBrowser !== "Default" && isDefaultAvailable ? (
        defaultBrowser == "Originator" ? (
          actions[browser]
        ) : (
          actions[defaultBrowser]
        )
      ) : (
        <Action.OpenInBrowser title="Open in Default Browser" url={url} />
      )}

      <ActionPanel.Section title={"Copy"}>
        <Action.CopyToClipboard title="Copy URL" content={url} shortcut={Keyboard.Shortcut.Common.Copy} />
      </ActionPanel.Section>
      <ActionPanel.Section title={"Open In"}>
        {Object.values(SupportedBrowsers)
          .filter(isAvailableOnPlatform)
          .map((supportedBrowser) => (
            <Fragment key={supportedBrowser}>{actions[supportedBrowser]}</Fragment>
          ))}
      </ActionPanel.Section>
    </ActionPanel>
  );
}

function ActionOpenPreferences() {
  return (
    <ActionPanel.Section>
      <Action
        icon={Icon.Gear}
        title="Open Command Preferences"
        shortcut={{
          macOS: { modifiers: ["cmd"], key: "," },
          Windows: { modifiers: ["ctrl"], key: "," },
        }}
        onAction={openCommandPreferences}
      />
    </ActionPanel.Section>
  );
}
