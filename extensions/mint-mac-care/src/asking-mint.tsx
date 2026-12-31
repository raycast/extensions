import { Action, ActionPanel, Icon, List } from "@raycast/api";
import { openMint } from "./mint-cli";

/**
 * The row a list shows while Mint's first answer is on its way. Each request
 * starts a Mint of its own in the background (about 1.5 s, up to 5 s on a busy
 * Mac, measured 2026-11-10), and until it answered the list was blank, which
 * read as Raycast waiting for Mint to be opened (Yukun, 2026-11-12). A row,
 * not an EmptyView: Raycast draws a row while it shows its loading bar.
 */
export function AskingMintRow({ title, detail }: { title: string; detail?: string }) {
  return (
    <List.Item
      id="asking-mint"
      icon={Icon.CircleProgress}
      title={title}
      detail={detail === undefined ? undefined : <List.Item.Detail markdown={detail} />}
      actions={
        <ActionPanel>
          <Action title="Open Mint" icon={Icon.AppWindow} onAction={() => openMint()} />
        </ActionPanel>
      }
    />
  );
}
