import {
  Action,
  ActionPanel,
  Alert,
  Color,
  Icon,
  LaunchType,
  List,
  Toast,
  confirmAlert,
  launchCommand,
  openExtensionPreferences,
  showToast,
} from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { UniGetUILegacyUnsupportedError, openUniGetUIWindow } from "../lib/client";

export interface ErrorEmptyViewProps {
  error: Error;
  onRetry?: () => void;
  showUpdatesShortcut?: boolean;
}

export async function runUniGetAction<T>(options: {
  loadingTitle: string;
  successTitle: string;
  successMessage?: string | ((result: T) => string | undefined);
  failureTitle: string;
  confirm?: {
    title: string;
    message: string;
    primaryTitle: string;
    destructive?: boolean;
  };
  action: () => Promise<T>;
  onSuccess?: (result: T) => void | Promise<void>;
}): Promise<T | undefined> {
  if (options.confirm) {
    const confirmed = await confirmAlert({
      title: options.confirm.title,
      message: options.confirm.message,
      primaryAction: {
        title: options.confirm.primaryTitle,
        style: options.confirm.destructive ? Alert.ActionStyle.Destructive : Alert.ActionStyle.Default,
      },
    });
    if (!confirmed) {
      return undefined;
    }
  }

  const toast = await showToast({
    style: Toast.Style.Animated,
    title: options.loadingTitle,
  });

  try {
    const result = await options.action();
    const message =
      typeof options.successMessage === "function" ? options.successMessage(result) : options.successMessage;
    toast.style = Toast.Style.Success;
    toast.title = options.successTitle;
    toast.message = message;
    if (options.onSuccess) {
      await options.onSuccess(result);
    }
    return result;
  } catch (error) {
    toast.hide();
    await showFailureToast(error, { title: options.failureTitle });
    return undefined;
  }
}

export function ErrorEmptyView({ error, onRetry, showUpdatesShortcut = true }: ErrorEmptyViewProps) {
  const isLegacyUnsupported = error instanceof UniGetUILegacyUnsupportedError;

  const handleOpenUpdates = async () => {
    try {
      await launchCommand({ name: "software-updates", type: LaunchType.UserInitiated });
    } catch (launchErr) {
      await showFailureToast(launchErr, { title: "Failed to Open Software Updates" });
    }
  };

  const handleOpenApp = async () => {
    await runUniGetAction({
      loadingTitle: "Opening UniGetUI...",
      successTitle: "Opened UniGetUI",
      failureTitle: "Failed to Open UniGetUI",
      action: () => openUniGetUIWindow(),
    });
  };

  return (
    <List.EmptyView
      icon={{
        source: isLegacyUnsupported ? Icon.ArrowUpCircle : Icon.Warning,
        tintColor: isLegacyUnsupported ? Color.Orange : Color.Red,
      }}
      title={isLegacyUnsupported ? "Requires UniGetUI 2026.3+" : "Could Not Connect to UniGetUI"}
      description={error.message}
      actions={
        <ActionPanel>
          {isLegacyUnsupported ? (
            <>
              {showUpdatesShortcut && (
                <Action title="Open Software Updates" icon={Icon.Download} onAction={handleOpenUpdates} />
              )}
              <Action title="Open UniGetUI" icon={Icon.AppWindow} onAction={handleOpenApp} />
              {onRetry && <Action title="Retry" icon={Icon.ArrowClockwise} onAction={onRetry} />}
              <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
            </>
          ) : (
            <>
              {onRetry && <Action title="Retry" icon={Icon.ArrowClockwise} onAction={onRetry} />}
              <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
            </>
          )}
        </ActionPanel>
      }
    />
  );
}
