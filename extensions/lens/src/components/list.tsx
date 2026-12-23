import { Action, ActionPanel, Icon, Keyboard, List, open, showToast, Toast } from "@raycast/api";
import { LENS_DATA_DIR } from "../lib/cache";
import { openLens, sendToLens } from "../lib/lens";
import { buildMarkdownLink } from "../lib/url";

async function openLensDataFolder(): Promise<void> {
  try {
    await open(LENS_DATA_DIR);
  } catch (error) {
    await showToast({
      style: Toast.Style.Failure,
      title: "Could not open Lens data folder",
      message: error instanceof Error ? error.message : String(error),
    });
  }
}

export function ListErrorView({
  title,
  description,
  onRetry,
}: {
  title: string;
  description: string;
  onRetry: () => void;
}) {
  return (
    <List.EmptyView
      icon={Icon.Warning}
      title={title}
      description={description}
      actions={
        <ActionPanel>
          <Action
            title="Retry"
            icon={Icon.ArrowClockwise}
            shortcut={Keyboard.Shortcut.Common.Refresh}
            onAction={onRetry}
          />
          <Action title="Open Lens" icon={Icon.AppWindow} onAction={openLens} />
          <Action title="Open Lens Data Folder" icon={Icon.Folder} onAction={openLensDataFolder} />
        </ActionPanel>
      }
    />
  );
}

export function SendToLensAction({
  url,
  title,
  label = "Send to Lens on iPhone",
  showHud = true,
  onSent,
}: {
  url: string;
  title: string;
  label?: string;
  showHud?: boolean;
  onSent?: () => void | Promise<void>;
}) {
  return (
    <Action
      title={label}
      icon={Icon.Mobile}
      shortcut={{ modifiers: ["ctrl", "cmd"], key: "l" }}
      onAction={async () => {
        if (await sendToLens(url, title, { showHud })) {
          await onSent?.();
        }
      }}
    />
  );
}

export function CopyMarkdownLinkAction({ title, url }: { title: string; url: string }) {
  return (
    <Action.CopyToClipboard
      title="Copy Markdown Link"
      content={buildMarkdownLink(title, url)}
      shortcut={Keyboard.Shortcut.Common.Copy}
    />
  );
}

export function RefreshAction({ onRefresh }: { onRefresh: () => void }) {
  return (
    <Action
      title="Refresh"
      icon={Icon.ArrowClockwise}
      shortcut={Keyboard.Shortcut.Common.Refresh}
      onAction={onRefresh}
    />
  );
}
