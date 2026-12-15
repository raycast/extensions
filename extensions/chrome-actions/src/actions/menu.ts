import { runChromeScript } from "./applescript";
import { getBrowserName } from "./browser";

export interface MenuItemMatcher {
  /**
   * Key equivalent as reported by Accessibility: the character and the modifier flags
   * (0 = ⌘, 1 = ⇧⌘, 2 = ⌥⌘, 3 = ⌥⇧⌘, ...). Matching on it works in any Chrome language and
   * avoids sending keystrokes, so global shortcuts such as Arc's cannot intercept the action.
   */
  keyEquivalent?: { char: string; modifiers: number };
  /** Menu item titles to match, for items that have no key equivalent. */
  titles?: string[];
  /** Optional menu bar title (e.g. "Tab", "File", "View") to check first for speed. */
  menu?: string;
  /** Whether to launch Chrome if it is not currently running. Defaults to false. */
  launchIfClosed?: boolean;
}

export type MenuClickResult = "clicked" | "disabled" | "not found" | "not running";

/**
 * Clicks the first Google Chrome menu item matching a key equivalent or one of the titles.
 * Checks the hinted menu first (when provided) before scanning the remaining menus,
 * and refuses to click disabled items.
 */
export async function clickChromeMenuItem({
  keyEquivalent,
  titles = [],
  menu,
  launchIfClosed = false,
}: MenuItemMatcher): Promise<MenuClickResult> {
  const keyCondition = keyEquivalent
    ? `(value of attribute "AXMenuItemCmdChar" of menuItem) is "${keyEquivalent.char}" and (value of attribute "AXMenuItemCmdModifiers" of menuItem) is ${keyEquivalent.modifiers}`
    : "false";
  const titleCondition = titles.length
    ? `(name of menuItem) is in {${titles.map((title) => `"${title}"`).join(", ")}}`
    : "false";

  const browser = getBrowserName();
  const runningGuard = launchIfClosed ? "" : `if application "${browser}" is not running then return "not running"`;

  const tryMenuBlock = (menuRef: string) => `
    repeat with menuItem in menu items of menu 1 of ${menuRef}
      set matched to false
      try
        if ${keyCondition} then set matched to true
      end try
      if not matched then
        try
          if ${titleCondition} then set matched to true
        end try
      end if
      if matched then
        if enabled of menuItem is false then return "disabled"
        click menuItem
        return "clicked"
      end if
    end repeat
  `;

  const fastPath = menu
    ? `
        try
          set targetMenu to menu bar item "${menu}" of menu bar 1
          ${tryMenuBlock("targetMenu")}
        end try
      `
    : "";

  const fallbackLoop = menu
    ? `
        repeat with menuBarItem in menu bar items of menu bar 1
          if (name of menuBarItem) is not "${menu}" then
            ${tryMenuBlock("menuBarItem")}
          end if
        end repeat
      `
    : `
        repeat with menuBarItem in menu bar items of menu bar 1
          ${tryMenuBlock("menuBarItem")}
        end repeat
      `;

  const result = await runChromeScript(`
    ${runningGuard}
    tell application "${browser}" to activate
    tell application "System Events"
      tell process "${browser}"
        ${fastPath}
        ${fallbackLoop}
        return "not found"
      end tell
    end tell
  `);

  const trimmed = result.trim();
  if (trimmed === "clicked" || trimmed === "disabled" || trimmed === "not running") {
    return trimmed;
  }
  return "not found";
}
