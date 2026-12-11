import { Keyboard } from "@raycast/api";

/**
 * Standard keyboard shortcuts used across the Stripe extension.
 * Centralizes shortcut definitions for consistency and easy modification.
 *
 * Every shortcut is either a `Keyboard.Shortcut.Common.*` shortcut or defines both macOS and Windows variants, and
 * none uses a shortcut Raycast reserves (such as ⌘P, ⌘, or ⌘⌫), which Raycast would silently ignore.
 * Shortcuts within one action panel must not collide: switching shortcuts use keys the copy shortcuts do not.
 */
export const SHORTCUTS = {
  /**
   * Primary copy action - typically for copying IDs
   */
  COPY_PRIMARY: {
    macOS: { modifiers: ["cmd"], key: "c" },
    Windows: { modifiers: ["ctrl"], key: "c" },
  },

  /**
   * Secondary copy action - typically for copying additional data
   */
  COPY_SECONDARY: Keyboard.Shortcut.Common.Copy,

  /**
   * Copy email address
   */
  COPY_EMAIL: {
    macOS: { modifiers: ["cmd", "shift"], key: "e" },
    Windows: { modifiers: ["ctrl", "shift"], key: "e" },
  },

  /**
   * Copy amount/financial data
   */
  COPY_AMOUNT: {
    macOS: { modifiers: ["cmd", "shift"], key: "a" },
    Windows: { modifiers: ["ctrl", "shift"], key: "a" },
  },

  /**
   * Copy ID (alternative)
   */
  COPY_ID: {
    macOS: { modifiers: ["cmd", "shift"], key: "i" },
    Windows: { modifiers: ["ctrl", "shift"], key: "i" },
  },

  /**
   * Copy customer ID
   */
  COPY_CUSTOMER_ID: {
    macOS: { modifiers: ["cmd", "shift"], key: "u" },
    Windows: { modifiers: ["ctrl", "shift"], key: "u" },
  },

  /**
   * Copy a type or kind (e.g. an event type)
   */
  COPY_TYPE: {
    macOS: { modifiers: ["cmd", "shift"], key: "t" },
    Windows: { modifiers: ["ctrl", "shift"], key: "t" },
  },

  /**
   * Copy a related object's ID (e.g. the object an event refers to)
   */
  COPY_OBJECT_ID: {
    macOS: { modifiers: ["cmd", "opt"], key: "i" },
    Windows: { modifiers: ["ctrl", "alt"], key: "i" },
  },

  /**
   * Open in browser (typically Stripe Dashboard)
   */
  OPEN_BROWSER: Keyboard.Shortcut.Common.Open,

  /**
   * Open preferences. ⌘, is reserved by Raycast (it already opens the preferences), so this uses ⌘⇧,.
   */
  OPEN_PREFERENCES: {
    macOS: { modifiers: ["cmd", "shift"], key: "," },
    Windows: { modifiers: ["ctrl", "shift"], key: "," },
  },

  /**
   * Edit action
   */
  EDIT: Keyboard.Shortcut.Common.Edit,

  /**
   * Delete/Cancel action. ⌘⌫ is reserved by Raycast, so this uses the common Remove shortcut.
   */
  DELETE: Keyboard.Shortcut.Common.Remove,

  /**
   * Cancel a subscription immediately. A dedicated shortcut (⌃⇧X), so the irreversible cancel is not on a generic
   * remove shortcut.
   */
  CANCEL_SUBSCRIPTION: {
    macOS: { modifiers: ["ctrl", "shift"], key: "x" },
    Windows: { modifiers: ["ctrl", "shift"], key: "x" },
  },

  /**
   * Refund action. ⌘R is the common Refresh shortcut, so a destructive refund uses ⌘⇧R.
   */
  REFUND: {
    macOS: { modifiers: ["cmd", "shift"], key: "r" },
    Windows: { modifiers: ["ctrl", "shift"], key: "r" },
  },

  /**
   * Partial refund (opens the amount form).
   */
  REFUND_PARTIAL: {
    macOS: { modifiers: ["cmd", "opt", "shift"], key: "r" },
    Windows: { modifiers: ["ctrl", "alt", "shift"], key: "r" },
  },

  /**
   * Switch environment. (⌘⇧E collided with COPY_EMAIL.)
   */
  SWITCH_ENVIRONMENT: {
    macOS: { modifiers: ["cmd", "shift"], key: "m" },
    Windows: { modifiers: ["ctrl", "shift"], key: "m" },
  },

  /**
   * Switch profile. (⌘⇧A collided with COPY_AMOUNT.)
   */
  SWITCH_PROFILE: {
    macOS: { modifiers: ["cmd", "shift"], key: "p" },
    Windows: { modifiers: ["ctrl", "shift"], key: "p" },
  },
} satisfies Record<string, Keyboard.Shortcut>;
