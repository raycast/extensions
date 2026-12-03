import { runAppleScript } from "@raycast/utils";
import { Application, captureException, getApplications, LocalStorage, open } from "@raycast/api";
import { BrowserSetup, Tab } from "../types/types";
import { ARC_BUNDLE_ID, DIA_BUNDLE_ID, CacheKey, TEST_URL, unsupportedBrowsers } from "./constants";
import { isEmpty } from "./common-utils";
import { recentOnTop } from "../types/preferences";

export const getBrowserSetup = async () => {
  try {
    // get browser applications
    const allOpenUrlApps = await getApplications(TEST_URL);
    const browsers = allOpenUrlApps.filter(
      (browser) => !unsupportedBrowsers.some((unsupported) => browser.name.includes(unsupported)) && browser.bundleId,
    );
    // get setup
    const localStorage = await LocalStorage.getItem<string>(CacheKey.BrowserSetup);
    if (!localStorage) {
      return browsers.map((browser) => {
        return {
          browser: browser,
          isChecked: true,
        };
      });
    } else {
      const browserSetup = JSON.parse(localStorage) as BrowserSetup[];
      return browsers.map((browser) => {
        const setup = browserSetup.find((setup) => setup.browser.path === browser.path);
        return {
          browser: browser,
          isChecked: setup ? setup.isChecked : true,
        };
      });
    }
  } catch (e) {
    captureException(e);
    console.error("Error fetching browsers");
  }
  return [];
};

const scriptJumpToWebkitTab = (browser: string, tab: Tab) => `
tell application "${browser}"
    activate
    set _wnd to first window where id is ${tab.windowId}
    set index of _wnd to 1
    set current tab of _wnd to tab ${tab.tabId} of _wnd
end tell
`;
const scriptJumpToChromeTab = (browser: string, tab: Tab) => `
tell application "${browser}"
  activate
  set _wnd to first window where id is ${tab.windowId}
  set index of _wnd to 1
  set active tab index of _wnd to ${tab.tabId}
end tell
`;

const jumpToWebkitTab = async (browser: string, tab: Tab) => {
  try {
    return await runAppleScript(scriptJumpToWebkitTab(browser, tab));
  } catch (e) {
    console.error(`Error jumpToWebkitTab for ${browser}`);
    return String(e);
  }
};

const jumpToChromeTab = async (browser: string, tab: Tab) => {
  try {
    return await runAppleScript(scriptJumpToChromeTab(browser, tab));
  } catch (e) {
    console.error(`Error jumpToChromeTab for ${browser}`);
    return String(e);
  }
};

export const jumpToBrowserTab = async (browser: Application, tab: Tab) => {
  if (browser.bundleId === ARC_BUNDLE_ID || browser.bundleId === DIA_BUNDLE_ID) {
    // Arc selects a tab with `select`; Dia's scripting dictionary uses `focus` instead.
    const action = browser.bundleId === DIA_BUNDLE_ID ? "focus" : "select";
    return await runAppleScriptOnArcAndDiaTab(browser, tab, action, true);
  } else {
    const webKitRet = await jumpToWebkitTab(browser.name, tab);
    if (isEmpty(webKitRet)) {
      return webKitRet;
    } else {
      const chromiumRet = await jumpToChromeTab(browser.name, tab);
      if (isEmpty(chromiumRet)) {
        return chromiumRet;
      } else {
        return await open(tab.url, browser);
      }
    }
  }
};

// The tab's URL and window id come from the browser, so they are passed as arguments
// instead of being written into the script source.
function scriptOnArcAndDia(browser: Application, action: string, activate = false) {
  return `
on run argv
  set targetURL to item 1 of argv
  set targetWindowId to item 2 of argv
  tell application "${browser.name}"
    if (count of windows) is 0 then
        make new window
    end if
    set foundTab to false
    repeat with aWindow in every window
        -- Only look in the tab's own window so a duplicate URL elsewhere isn't focused or closed.
        if targetWindowId is "" or ((id of aWindow) as text) is targetWindowId then
            repeat with aTab in every tab of aWindow
                set currentURL to URL of aTab
                if currentURL is equal to targetURL then
                    set foundTab to true
                    tell aTab to ${action}
                    exit repeat
                end if
            end repeat
        end if
        if foundTab then exit repeat
    end repeat
    if foundTab is false then
        error "Tab not found"
    end if
    if ${activate} then
        activate
    end if
  end tell
end run
    `;
}

const runAppleScriptOnArcAndDiaTab = async (browser: Application, tab: Tab, action: string, activate = false) => {
  try {
    return await runAppleScript(scriptOnArcAndDia(browser, action, activate), [tab.url, tab.windowId]);
  } catch (e) {
    console.error(`Error runAppleScriptOnArcAndDiaTab for ${browser.name}`);
    return String(e);
  }
};

const scriptCloseTab = (browser: string, tab: Tab) => `
tell application "${browser}"
    set _wnd to first window where id is ${tab.windowId}
    tell _wnd
        set tabList to tabs
        if ${tab.tabId} ≤ (count tabList) then
            close (item ${tab.tabId} of tabList)
        else
            error "Tab index out of range."
        end if
    end tell
end tell
`;

export const closeBrowserTab = async (browser: Application, tab: Tab) => {
  try {
    if (browser.bundleId === ARC_BUNDLE_ID || browser.bundleId === DIA_BUNDLE_ID) {
      return await runAppleScriptOnArcAndDiaTab(browser, tab, "close", false);
    } else {
      return await runAppleScript(scriptCloseTab(browser.name, tab));
    }
  } catch (e) {
    console.error(`Error closeBrowserTab for ${browser.name}`);
    return String(e);
  }
};

const scriptBrowserTabs = (browser: string) => `
tell application "${browser}"
	if running then
		set output to ""
		repeat with aWindow in every window
			try
				set windowId to id of aWindow
				if windowId is missing value then
					set windowId to ""
				end if
				set chromiumTabIndex to 0
				repeat with aTab in every tab of aWindow
					set chromiumTabIndex to chromiumTabIndex + 1
					set tabName to ""
					try
						-- WebKit
						set tabName to name of aTab
					on error
						-- Chromium
						set tabName to title of aTab
					end try
					if tabName is missing value then
						set tabName to ""
					end if

					set tabUrl to ""
					try
						set tabUrl to URL of aTab
					end try
					if tabUrl is missing value then
						set tabUrl to ""
					end if

					set tabIndex to chromiumTabIndex
					try
						-- WebKit
						set tabIndex to index of aTab
					end try
					if tabIndex is missing value then
						set tabIndex to chromiumTabIndex
					end if

					set tabInfo to tabName & "\n" & tabUrl & "\n" & windowId & "\n" & tabIndex & "\n---tab---\n"
					set output to output & tabInfo
				end repeat
			end try
		end repeat
		return output
	else
		return ""
	end if
end tell
`;

export const getTabsString = async (browser: string) => {
  try {
    return await runAppleScript(scriptBrowserTabs(browser));
  } catch (e) {
    captureException(e);
    console.error(`Error fetching tabs for ${browser}`);
  }
  return undefined;
};

const parseTabs = (browser: Application, tabs: string): Tab[] => {
  try {
    const tabStrList = tabs.split("\n---tab---\n").filter((tab) => tab.trim().length > 0);
    const tabList = tabStrList.map((tabStr) => {
      const parts = tabStr.split("\n");
      const tabId = parts.pop() ?? "";
      const windowId = parts.pop() ?? "";
      const url = parts.pop() ?? "";
      const title = parts.join("\n");
      let domain = "";
      try {
        domain = new URL(url).hostname;
      } catch {
        // tabs without a valid URL have no domain
      }
      return { browser: browser.name, title: title || "Untitled", url, domain, windowId, tabId };
    });
    return recentOnTop ? tabList.reverse() : tabList;
  } catch (e) {
    captureException(e);
    console.error("Error parsing tabs");
  }
  return [];
};

export const getBrowsersTabs = async () => {
  try {
    const browserSetup = await getBrowserSetup();
    const browsers = browserSetup.filter((setup) => setup.isChecked).map((setup) => setup.browser);

    const tabsResultsPromises = browsers.map(async (browser) => {
      const tabsString = await getTabsString(browser.name);
      if (tabsString) {
        return {
          browser,
          tabs: parseTabs(browser, tabsString),
        };
      }
      return null;
    });

    const tabsResults = await Promise.all(tabsResultsPromises);

    return tabsResults.filter((result) => result !== null);
  } catch (error) {
    captureException(error);
    console.error("Error fetching browser tabs");
    return [];
  }
};
