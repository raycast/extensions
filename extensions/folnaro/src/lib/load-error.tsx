import { Action, ActionPanel, Icon, Keyboard, List, open, openExtensionPreferences } from "@raycast/api";
import type { FolnaroApi } from "./folnaro";
import { describeError, errorDetails } from "./presentation";
import { APP_STORE_SEARCH_URL, openFolnaro, showError } from "./raycast";
import { t } from "./text";

/**
 * What a list shows when Folnaro could not be read: the cause and the next step, never an empty
 * result. Commands that use it need no extra toast.
 */
export function LoadErrorView(props: { api: FolnaroApi; error: unknown; onRetry: () => void }) {
  const { title, message, offerAppStore, offerOpenFolnaro } = describeError(props.error);
  return (
    <List.EmptyView
      icon={Icon.Warning}
      title={title}
      description={message}
      actions={
        <ActionPanel>
          {offerOpenFolnaro ? (
            <Action
              title={t("action.openFolnaro")}
              icon={Icon.AppWindow}
              onAction={() => openFolnaro().catch((failure) => showError(failure))}
            />
          ) : null}
          {offerAppStore ? (
            <Action
              title={t("action.openAppStore")}
              icon={Icon.AppWindow}
              onAction={() => open(APP_STORE_SEARCH_URL)}
            />
          ) : null}
          <Action
            title={t("action.tryAgain")}
            icon={Icon.ArrowClockwise}
            shortcut={Keyboard.Shortcut.Common.Refresh}
            onAction={() => {
              props.api.client.retry?.();
              props.onRetry();
            }}
          />
          <Action.CopyToClipboard title={t("action.copyErrorDetails")} content={errorDetails(props.error)} />
          {offerAppStore ? (
            <Action
              title={t("action.openExtensionPreferences")}
              icon={Icon.Gear}
              onAction={() => openExtensionPreferences()}
            />
          ) : null}
        </ActionPanel>
      }
    />
  );
}

/** A write command whose switch is off in Folnaro: which one to turn on, then Try Again. */
export function LockedView(props: { title: string; description: string; onRetry: () => void }) {
  return (
    <List.EmptyView
      icon={Icon.Lock}
      title={props.title}
      description={props.description}
      actions={
        <ActionPanel>
          <Action
            title={t("action.openFolnaro")}
            icon={Icon.AppWindow}
            onAction={() => openFolnaro().catch((failure) => showError(failure))}
          />
          <Action
            title={t("action.tryAgain")}
            icon={Icon.ArrowClockwise}
            shortcut={Keyboard.Shortcut.Common.Refresh}
            onAction={props.onRetry}
          />
        </ActionPanel>
      }
    />
  );
}
