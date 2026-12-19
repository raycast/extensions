import { Keyboard } from "@raycast/api";

/**
 * Every keyboard shortcut the extension assigns, in one place.
 *
 * Two rules this table enforces (ENG-2957):
 *
 * 1. **No two actions in the same ActionPanel share a shortcut.** Each panel uses
 *    at most one of `copyPrimary` / `copyDate` / `copyPhone`, plus `back` and
 *    `signOut`, and none of them collide with Raycast's automatic ↵ / ⌘↵ on the
 *    first two actions of a panel.
 * 2. **Every binding is spelled out per platform.** The manifest declares macOS
 *    and Windows; a bare `{ modifiers: ["cmd"], … }` object is ambiguous there
 *    (flagged by `@raycast/no-ambiguous-platform-shortcut`), so custom shortcuts
 *    use the `{ macOS, Windows }` form and common ones reuse
 *    `Keyboard.Shortcut.Common`, which is already platform-aware.
 *
 * None of these match a Raycast-reserved shortcut (⌘↵, ⌘K, ⌘,, ⌘P, ⌘W, ⌘Q, ⌘A,
 * Esc, …; see `@raycast/no-reserved-shortcut`).
 */
export const Shortcuts = {
  /** Primary copy action of a panel — the item's name, email, or file name. */
  copyPrimary: {
    macOS: { modifiers: ["cmd"], key: "c" },
    Windows: { modifiers: ["ctrl"], key: "c" },
  },
  /** Secondary copy: an expiration item's date. */
  copyDate: {
    macOS: { modifiers: ["cmd", "shift"], key: "d" },
    Windows: { modifiers: ["ctrl", "shift"], key: "d" },
  },
  /** Secondary copy: a contact's phone number. */
  copyPhone: {
    macOS: { modifiers: ["cmd", "shift"], key: "p" },
    Windows: { modifiers: ["ctrl", "shift"], key: "p" },
  },
  /** Pop back to the contact list from a contact's expirations. */
  back: {
    macOS: { modifiers: ["cmd"], key: "[" },
    Windows: { modifiers: ["ctrl"], key: "[" },
  },
  /** Destructive Sign Out, present in every panel's Account section. */
  signOut: {
    macOS: { modifiers: ["cmd", "shift"], key: "x" },
    Windows: { modifiers: ["ctrl", "shift"], key: "x" },
  },
  /** Success-toast follow-up: create an expiration for the contact just created. */
  createExpirationForContact: Keyboard.Shortcut.Common.New,
  /** Success-toast follow-up: open the record just created in the web app. */
  openInWebApp: Keyboard.Shortcut.Common.Open,
} satisfies Record<string, Keyboard.Shortcut>;
