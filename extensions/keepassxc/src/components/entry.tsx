import type { ReactNode } from "react";
import {
  Action,
  ActionPanel,
  Clipboard,
  closeMainWindow,
  Color,
  getPreferenceValues,
  Icon,
  Keyboard,
  List,
  open,
  showHUD,
  showToast,
  Toast,
} from "@raycast/api";
import { getFavicon, showFailureToast } from "@raycast/utils";

import { getGroupLabel, isExpired } from "../entries/entry-listing";
import { fillTotp } from "../keepassxc/placeholder-processor";
import { getTotpCode } from "../keepassxc/totp";
import type { Entry as KeePassEntry } from "../keepassxc/xml-entries-parser";
import { truncate } from "../utils/text";
import { isValidUrl } from "../utils/url-checker";

/** Whether to show favicons in the UI */
const userInterfaceFavicon = getPreferenceValues<Preferences.Search>().userInterfaceFavicon;

interface EntryProps {
  entry: KeePassEntry;
  /** The name of the database of the entry, shown if set */
  databaseName?: string;
  isPinned: boolean;
  /** A function pinning or unpinning the entry */
  onTogglePin: () => void;
  /** The actions of the list (e.g. creating an entry), shown after the entry's ones */
  listActions: ReactNode;
}

/**
 * Pastes a value in the frontmost application and closes Raycast, or shows
 * why it couldn't paste
 *
 * @param value - The value to paste
 */
const pasteAndClose = async (value: string): Promise<void> => {
  try {
    await Clipboard.paste(value);
    await closeMainWindow();
  } catch (error) {
    showFailureToast(error, {
      title: "Couldn't Paste",
      // error 4: Raycast lacks the Accessibility permission (macOS)
      ...(String(error).includes("Keyboard.Shortcut.Virtualization.Error error 4") && {
        message: "Raycast needs the Accessibility permission",
        primaryAction: {
          title: "Open Accessibility Settings",
          onAction: () => open("x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility"),
        },
      }),
    });
  }
};

/**
 * List item of an entry, with its actions
 */
function Entry({ entry, databaseName, isPinned, onTogglePin, listActions }: EntryProps) {
  /**
   * Creates an action handler running `action` on a field of the entry, with
   * its `{TOTP}` placeholder filled, or showing an error if the field is empty
   *
   * @param field - The field of the entry
   * @param name - The name of the field, for the error message
   * @param action - The action to run on the value of the field
   * @returns The action handler
   */
  const withField = (field: keyof KeePassEntry, name: string, action: (value: string) => void) => (): void => {
    if (entry[field] === "") {
      showToast(Toast.Style.Failure, "Error", `No ${name} Set`);
    } else {
      action(fillTotp(entry[field], entry.totpUrl));
    }
  };

  /**
   * Creates an action handler running `action` on the current TOTP code, or
   * showing an error if there is no TOTP or its URL is invalid
   *
   * @param action - The action to run on the code
   * @returns The action handler
   */
  const withTotpCode = (action: (code: string) => void) =>
    withField("totpUrl", "TOTP", (totpUrl) => {
      try {
        action(getTotpCode(totpUrl));
      } catch {
        showToast(Toast.Style.Failure, "Error", "Invalid TOTP URL");
      }
    });

  // an expired entry shows a heartbeat, and its status icons are gray (Raycast can't color the title and subtitle)
  const expired = isExpired(entry);

  /**
   * Gets the color of the icon showing whether a field is set: green if it is, gray otherwise or if the entry expired
   *
   * @param value - The value of the field
   * @returns The color of the icon
   */
  const statusColor = (value: string): Color => (value !== "" && !expired ? Color.Green : Color.SecondaryText);

  // the username and the group get the width of the database tag when it's hidden (a single database)
  const secondaryLength = databaseName ? 12 : 18;

  return (
    <List.Item
      title={{ value: truncate(entry.title, 22), tooltip: `Title: ${entry.title}` }}
      icon={
        userInterfaceFavicon
          ? isValidUrl(entry.url)
            ? getFavicon(entry.url, { fallback: Icon.QuestionMarkCircle })
            : { source: Icon.QuestionMarkCircle, tintColor: Color.SecondaryText }
          : undefined
      }
      subtitle={{ value: truncate(entry.username, secondaryLength), tooltip: `Username: ${entry.username}` }}
      accessories={[
        expired
          ? {
              icon: { source: Icon.Heartbeat, tintColor: Color.Blue },
              tooltip: `Expired on ${new Date(entry.expiryTime).toLocaleString()}`,
            }
          : {},
        isPinned ? { icon: { source: Icon.Star, tintColor: Color.Yellow }, tooltip: "Pinned" } : {},
        databaseName
          ? {
              tag: { value: truncate(databaseName, 12), color: Color.SecondaryText },
              icon: Icon.HardDrive,
              tooltip: `Database: ${databaseName}`,
            }
          : {},
        entry.group !== ""
          ? {
              tag: { value: getGroupLabel(entry.group, secondaryLength), color: Color.SecondaryText },
              icon: Icon.Folder,
              tooltip: `Group: ${entry.group}`,
            }
          : {},
        {
          icon: { source: Icon.Clock, tintColor: statusColor(entry.totpUrl) },
          tooltip: entry.totpUrl !== "" ? "TOTP Set" : "TOTP Unset",
        },
        {
          icon: { source: Icon.Key, tintColor: statusColor(entry.password) },
          tooltip: entry.password !== "" ? "Password Set" : "Password Unset",
        },
        {
          icon: { source: Icon.Link, tintColor: statusColor(entry.url) },
          tooltip: entry.url !== "" ? "URL Set" : "URL Unset",
        },
      ]}
      actions={
        <ActionPanel>
          <ActionPanel.Section title="Paste">
            <Action
              title="Paste Password"
              icon={Icon.BlankDocument}
              onAction={withField("password", "Password", pasteAndClose)}
            />
            <Action
              title="Paste Username"
              icon={Icon.BlankDocument}
              shortcut={{ modifiers: ["shift"], key: "enter" }}
              onAction={withField("username", "Username", pasteAndClose)}
            />
            <Action
              title="Paste TOTP"
              icon={Icon.BlankDocument}
              shortcut={{ modifiers: ["opt"], key: "enter" }}
              onAction={withTotpCode(pasteAndClose)}
            />
            <Action
              title="Paste URL"
              icon={Icon.BlankDocument}
              shortcut={{
                macOS: { modifiers: ["ctrl"], key: "enter" },
                Windows: { modifiers: ["ctrl"], key: "enter" },
              }}
              onAction={withField("url", "URL", pasteAndClose)}
            />
          </ActionPanel.Section>
          <ActionPanel.Section title="Copy">
            <Action
              title="Copy Password"
              icon={Icon.Clipboard}
              shortcut={{ macOS: { modifiers: ["cmd"], key: "g" }, Windows: { modifiers: ["ctrl"], key: "g" } }}
              onAction={withField("password", "Password", (password) => {
                Clipboard.copy(password, { concealed: true });
                showHUD("Password has been copied to clipboard");
              })}
            />
            <Action
              title="Copy Username"
              icon={Icon.Clipboard}
              shortcut={{ macOS: { modifiers: ["cmd"], key: "b" }, Windows: { modifiers: ["ctrl"], key: "b" } }}
              onAction={withField("username", "Username", (username) => {
                Clipboard.copy(username);
                showHUD("Username has been copied to clipboard");
              })}
            />
            <Action
              title="Copy TOTP"
              icon={Icon.Clipboard}
              shortcut={{ macOS: { modifiers: ["cmd"], key: "t" }, Windows: { modifiers: ["ctrl"], key: "t" } }}
              onAction={withTotpCode((code) => {
                Clipboard.copy(code, { concealed: true });
                showHUD("TOTP has been copied to clipboard");
              })}
            />
            <Action
              title="Copy URL"
              icon={Icon.Clipboard}
              shortcut={{ macOS: { modifiers: ["cmd"], key: "u" }, Windows: { modifiers: ["ctrl"], key: "u" } }}
              onAction={withField("url", "URL", (url) => {
                Clipboard.copy(url);
                showHUD("URL has been copied to clipboard");
              })}
            />
          </ActionPanel.Section>
          <Action
            title="Open URL"
            icon={Icon.Globe}
            shortcut={{
              macOS: { modifiers: ["shift", "cmd"], key: "u" },
              Windows: { modifiers: ["shift", "ctrl"], key: "u" },
            }}
            onAction={withField("url", "URL", open)}
          />
          <Action
            title={isPinned ? "Unpin Entry" : "Pin Entry"}
            icon={isPinned ? Icon.StarDisabled : Icon.Star}
            shortcut={Keyboard.Shortcut.Common.Save}
            onAction={onTogglePin}
          />
          {listActions}
        </ActionPanel>
      }
    />
  );
}

export { Entry };
