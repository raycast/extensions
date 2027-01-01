import { runAppleScript, showFailureToast } from "@raycast/utils";
import { popToRoot } from "@raycast/api";
import { Tab } from "../interfaces";
import { NOT_INSTALLED_MESSAGE } from "../constants";

export async function getOpenTabs(useOriginalFavicon: boolean): Promise<Tab[]> {
  const faviconFormula = useOriginalFavicon
    ? `execute of tab _tab_index of window _window_index javascript ¬
                    "document.head.querySelector('link[rel~=icon]').href;"`
    : '""';

  await checkAppInstalled();

  const openTabs = await runAppleScript(`
      set _output to ""
      tell application "Opera"
        set _window_index to 1
        repeat with w in windows
          set _tab_index to 1
          repeat with t in tabs of w
            set _title to get title of t
            set _url to get URL of t
            set _favicon to ${faviconFormula}
            set _output to (_output & _title & "${Tab.TAB_CONTENTS_SEPARATOR}" & _url & "${Tab.TAB_CONTENTS_SEPARATOR}" & _favicon & "${Tab.TAB_CONTENTS_SEPARATOR}" & _window_index & "${Tab.TAB_CONTENTS_SEPARATOR}" & _tab_index & "\\n")
            set _tab_index to _tab_index + 1
          end repeat
          set _window_index to _window_index + 1
          if _window_index > count windows then exit repeat
        end repeat
      end tell
      return _output
  `);

  return openTabs
    .split("\n")
    .filter((line) => line.length !== 0)
    .map((line) => Tab.parse(line));
}

const getNewTabScript = (address?: string) => {
  // Quotes and backslashes would break the AppleScript string.
  const url = address?.replace(/["\\]/g, encodeURIComponent);

  return `
      tell application "Opera"
        activate
        if (count of windows) is 0 then
          set targetWindow to make new window
          ${url ? `set URL of active tab of targetWindow to "${url}"` : ""}
        else
          tell window 1
            set newTab to make new tab ${url ? `with properties {URL:"${url}"}` : ""}
          end tell
        end if
      end tell
      return true
    `;
};

export async function openNewTab(queryText: string | null | undefined) {
  try {
    const script = getNewTabScript(
      queryText ? `https://www.google.com/search?q=${encodeURIComponent(queryText)}` : undefined,
    );

    await checkAppInstalled();
    await runAppleScript(script);
    await popToRoot({ clearSearchBar: true });
  } catch (error) {
    await showFailureToast(error);
  }
}

export async function openNewHistoryTab(url: string) {
  try {
    await runAppleScript(getNewTabScript(url));
    await popToRoot({ clearSearchBar: true });
  } catch (error) {
    await showFailureToast(error);
  }
}

export async function setActiveTab(tab: Tab): Promise<void> {
  await runAppleScript(`
    tell application "Opera"
      activate
      set index of window (${tab.windowsIndex} as number) to (${tab.windowsIndex} as number)
      set active tab index of window (${tab.windowsIndex} as number) to (${tab.tabIndex} as number)
    end tell
    return true
  `);
}

const checkAppInstalled = async () => {
  const appInstalled = await runAppleScript(`
set isInstalled to false
try
    do shell script "osascript -e 'exists application \\"Opera\\"'"
    set isInstalled to true
end try

return isInstalled`);
  if (appInstalled === "false") {
    throw new Error(NOT_INSTALLED_MESSAGE);
  }
};
