import { BrowserExtension, Toast, environment, getFrontmostApplication, showToast } from "@raycast/api";
import { runAppleScript, usePromise } from "@raycast/utils";

export type BrowserLink = {
  url: string;
  title?: string;
};

const SEPARATOR = "\n";

/**
 * Runs an AppleScript expression pair that returns the URL and title joined by a linefeed,
 * and splits the result into a {@link BrowserLink}.
 */
async function runLinkScript(app: string, urlExpr: string, titleExpr: string): Promise<BrowserLink> {
  const result = await runAppleScript(`
    tell application "${app}"
      set theURL to ${urlExpr}
      set theTitle to ""
      try
        set theTitle to ${titleExpr}
      end try
      return theURL & linefeed & theTitle
    end tell
  `);
  const index = result.indexOf(SEPARATOR);
  if (index === -1) {
    return { url: result };
  }
  const title = result.slice(index + SEPARATOR.length).trim();
  return { url: result.slice(0, index), title: title || undefined };
}

/**
 * Custom hook to get the current URL and title from the active browser tab.
 *
 * This hook attempts to retrieve the link using the following methods in order:
 * 1. Browser Extension API (if available) - preferred method, works cross-platform
 * 2. AppleScript - fallback for supported browsers (macOS only)
 *
 * On Windows/Linux, the Browser Extension is required as AppleScript is not available.
 *
 * The title is omitted when it cannot be read (e.g. Firefox and Zen, which only expose the URL bar).
 *
 * @returns {Promise<BrowserLink>} The URL and title of the active browser tab
 * @throws {Error} If the browser is not supported or no active tab is found
 */
export function useBrowserLink() {
  return usePromise(
    async (): Promise<BrowserLink> => {
      // Check if Browser Extension API is available
      if (environment.canAccess(BrowserExtension)) {
        try {
          const tabs = await BrowserExtension.getTabs();
          // Find the active tab, or fall back to the first tab
          const tab = tabs.find((t) => t.active && t.url) ?? (tabs[0]?.url ? tabs[0] : undefined);

          if (tab) {
            return { url: tab.url, title: tab.title?.trim() || undefined };
          }

          throw new Error("No active tab found");
        } catch (error) {
          // Fallback to AppleScript if Browser Extension API fails
          console.warn("Browser Extension API failed:", error);
        }
      }

      // AppleScript fallback only works on macOS
      if (process.platform !== "darwin") {
        throw new Error("Please install the Raycast Browser Extension to use this feature on Windows/Linux");
      }

      // Fallback: AppleScript-based processing (macOS only)
      const app = await getFrontmostApplication();

      const chromium = (name: string) =>
        runLinkScript(name, "URL of active tab of front window", "title of active tab of front window");

      switch (app.bundleId) {
        case "company.thebrowser.Browser":
          return chromium("Arc");
        case "com.vivaldi.Vivaldi":
          return chromium("Vivaldi");
        case "com.google.Chrome":
          return chromium("Google Chrome");
        case "com.brave.Browser":
          return chromium("Brave Browser");
        case "net.imput.helium":
          return chromium("Helium");
        case "com.apple.Safari":
          return runLinkScript("Safari", "URL of front document", "name of front document");
        case "com.kagi.kagimacOS":
          return runLinkScript("Orion", "URL of front document", "name of front document");
        case "org.mozilla.firefox": {
          const url = await runAppleScript(`
            tell application "System Events"
              set firefox to application process "Firefox"

              -- HACK: It is important to get the list of UI elements; otherwise, we get an error
              get properties of firefox

              set frontWindow to front window of firefox
              set firstGroup to first group of frontWindow
              set navigation to toolbar "Navigation" of firstGroup
              get value of UI element 1 of combo box 1 of navigation
            end tell
          `);
          return { url };
        }
        case "app.zen-browser.zen": {
          const url = await runAppleScript(`
            tell application "System Events"
                set zen to application process "Zen"

                get properties of zen

                set frontWindow to front window of zen
                set firstGroup to first group of frontWindow
                set navigation to toolbar "Navigation" of group 1 of group 1 of firstGroup
                get value of UI element 1 of combo box 1 of group 1 of navigation
            end tell
          `);
          return { url };
        }
        case "company.thebrowser.dia":
          return runLinkScript(
            "Dia",
            "URL of (first tab of front window whose isFocused is true)",
            "title of (first tab of front window whose isFocused is true)",
          );
        default:
          break;
      }

      // Fallback for browsers whose bundleId is not recognized by Raycast API (Vivaldi + Arc)
      if (app?.name === "Vivaldi.app" || app?.name === "Arc") {
        return chromium(app.name === "Arc" ? "Arc" : "Vivaldi");
      }

      throw new Error(`Unsupported App: ${app.name}`);
    },
    [],
    {
      onError: (error) => {
        showToast(Toast.Style.Failure, error.message);
      },
    },
  );
}
