import { FolnaroError, isFolnaroError, type PermissionSwitch } from "./errors";
import { t, type StringKey } from "./text";

export interface ErrorPresentation {
  title: string;
  message?: string;
  /** The extension cannot fix it; the person has to do something in Folnaro or the App Store. */
  needsUserAction: boolean;
  /** Offer the App Store page (Folnaro missing or outdated). */
  offerAppStore: boolean;
  /** Offer to open Folnaro (a switch to turn on, an unlock, an update to finish). */
  offerOpenFolnaro: boolean;
}

export function permissionLabel(permission: PermissionSwitch | undefined): string {
  return t(`permission.${permission ?? "read"}` as StringKey);
}

/**
 * Turns any error into a calm toast: a known cause and a next step. Tool errors without a known
 * cause show the helper's own message, which is already in English (FOLNARO_LANGUAGE is set).
 */
export function describeError(error: unknown): ErrorPresentation {
  const base = { needsUserAction: false, offerAppStore: false, offerOpenFolnaro: false };
  if (!isFolnaroError(error)) {
    return { ...base, title: t("error.tool.title"), message: error instanceof Error ? error.message : String(error) };
  }
  const folnaroError: FolnaroError = error;
  switch (folnaroError.kind) {
    case "appNotInstalled":
      return {
        ...base,
        title: t("error.appNotInstalled.title"),
        message: t("error.appNotInstalled.message"),
        needsUserAction: true,
        offerAppStore: true,
      };
    case "helperMissing":
      return {
        ...base,
        title: t("error.helperMissing.title"),
        message: t("error.helperMissing.message"),
        needsUserAction: true,
        offerAppStore: true,
      };
    case "helperExited":
      return {
        ...base,
        title: t("error.helperExited.title"),
        message: t("error.helperExited.message"),
        offerOpenFolnaro: true,
      };
    case "timeout":
      return { ...base, title: t("error.timeout.title"), message: t("error.timeout.message") };
    case "notApproved":
      return {
        ...base,
        title: t("error.notApproved.title"),
        message: t("error.notApproved.message"),
        needsUserAction: true,
        offerOpenFolnaro: true,
      };
    case "permissionDenied": {
      const permission = permissionLabel(folnaroError.permission);
      return {
        ...base,
        title: t("error.permission.title", { permission }),
        message: t("error.permission.message", { permission }),
        needsUserAction: true,
        offerOpenFolnaro: true,
      };
    }
    case "readOnlyMode":
      return {
        ...base,
        title: t("error.readOnly.title"),
        message: t("error.readOnly.message"),
        needsUserAction: true,
        offerOpenFolnaro: true,
      };
    case "timerRunning":
      return { ...base, title: t("error.timerRunning.title"), message: t("error.timerRunning.message") };
    case "timerNotRunning":
      return { ...base, title: t("error.timerNotRunning.title") };
    case "duplicateReceipt":
      return {
        ...base,
        title: t("error.duplicateReceipt.title"),
        message: t("error.duplicateReceipt.message"),
        offerOpenFolnaro: true,
      };
    case "receiptLeftBehind": {
      // Why the receipt was refused comes first, then what is left to clean up.
      const cause = describeError(folnaroError.cause);
      const leftBehind = t("error.receiptLeftBehind.message", { vendor: folnaroError.vendor ?? "" });
      return {
        ...base,
        title: cause.title,
        message: cause.message ? `${cause.message.replace(/[.\s]+$/, "")}. ${leftBehind}` : leftBehind,
        needsUserAction: true,
        offerOpenFolnaro: true,
      };
    }
    case "protocol":
      return { ...base, title: t("error.protocol.title"), message: folnaroError.message };
    case "tool":
      return { ...base, title: t("error.tool.title"), message: folnaroError.message };
  }
}

/** What Copy Error Details puts on the clipboard: exactly the text on screen, nothing the person has not seen. */
export function errorDetails(error: unknown): string {
  const { title, message } = describeError(error);
  return [title, message].filter(Boolean).join("\n");
}

/** Whether the title alone says what is wrong; tool, protocol and foreign errors have a generic one. */
export function isKnownCause(error: unknown): boolean {
  return isFolnaroError(error) && error.kind !== "tool" && error.kind !== "protocol";
}

/**
 * One line for a menu bar action, where a toast has no window to appear in. The title names a known
 * cause; only the generic titles need the message with them.
 */
export function errorHud(error: unknown): string {
  const { title, message } = describeError(error);
  return isKnownCause(error) || !message ? title : `${title}. ${message}`;
}
