import { Action, ActionPanel, Detail, Icon, Keyboard } from "@raycast/api";
import { useEffect, useState } from "react";
import { getQrCodeFileUrl } from "../qr-cache";
import {
  buildAdbCommand,
  buildSimctlCommand,
  parseDeeplinkDetails,
} from "../url";

export interface QrGuideDetailProps {
  url: string;
  rememberedBundleId?: string;
  onOpenSimulator: () => Promise<void>;
  onOpenAndroid: () => Promise<void>;
  onOpenPhysicalIos: () => Promise<void>;
  onCopyUrl: () => Promise<void>;
}

export function QrGuideDetail({
  url,
  rememberedBundleId,
  onOpenSimulator,
  onOpenAndroid,
  onOpenPhysicalIos,
  onCopyUrl,
}: QrGuideDetailProps) {
  const [qrFileUrl, setQrFileUrl] = useState<string | null>(null);
  const details = parseDeeplinkDetails(url);

  useEffect(() => {
    let cancelled = false;
    async function generate() {
      const fileUrl = await getQrCodeFileUrl(url, 320);
      if (!cancelled) {
        setQrFileUrl(fileUrl);
      }
    }
    void generate();
    return () => {
      cancelled = true;
    };
  }, [url]);

  const markdown = [
    qrFileUrl ? `![QR Code](${qrFileUrl})` : "_Generating QR code..._",
    "",
    "```",
    url,
    "```",
    "",
    "### Open on a Physical iPhone",
    "",
    "- **Option 1 (Camera):** Scan the QR code above with the iPhone Camera app. Works for any custom scheme or universal link without a cable.",
    "- **Option 2 (devicectl):** Press `⌘I` to send the link directly via `xcrun devicectl` when the iPhone is paired (USB or Wi-Fi) and unlocked.",
    "- **Option 3 (Universal Clipboard):** Press `⌘⇧C` to copy the link, then paste it into the Safari address bar on your iPhone.",
    "- **Option 4 (Apple Notes):** Paste the link into Apple Notes (synced via iCloud) to keep clickable links on hand.",
    "",
    "> **Expo / React Native note:** For Expo or React Native development links, make sure the development app is connected to its Metro server.",
  ].join("\n");

  return (
    <Detail
      isLoading={!qrFileUrl}
      navigationTitle="QR Code & Physical iPhone Guide"
      markdown={markdown}
      metadata={
        <Detail.Metadata>
          <Detail.Metadata.Label
            title="Scheme"
            text={details.scheme ? `${details.scheme}://` : "Unknown"}
          />
          <Detail.Metadata.Label
            title="Host / Path"
            text={details.hostAndPath}
          />
          <Detail.Metadata.Label
            title="Query Params"
            text={String(details.queryParamCount)}
          />
          {rememberedBundleId && (
            <Detail.Metadata.Label
              title={`iPhone App (${details.scheme})`}
              text={rememberedBundleId}
            />
          )}
        </Detail.Metadata>
      }
      actions={
        <ActionPanel>
          <ActionPanel.Section title="Open Deeplink">
            <Action
              title="Open in iOS Simulator"
              icon={Icon.Mobile}
              onAction={onOpenSimulator}
            />
            <Action
              title="Open on Physical iPhone"
              icon={Icon.Mobile}
              shortcut={{ modifiers: ["cmd"], key: "i" }}
              onAction={onOpenPhysicalIos}
            />
            <Action
              title="Open in Android Emulator / Device"
              icon={Icon.Phone}
              shortcut={{ modifiers: ["cmd", "shift"], key: "a" }}
              onAction={onOpenAndroid}
            />
          </ActionPanel.Section>
          <ActionPanel.Section title="Copy">
            <Action
              title="Copy URL (iPhone / Safari)"
              icon={Icon.Clipboard}
              shortcut={Keyboard.Shortcut.Common.Copy}
              onAction={onCopyUrl}
            />
            <Action.CopyToClipboard
              title="Copy Simctl Command"
              content={buildSimctlCommand(url)}
            />
            <Action.CopyToClipboard
              title="Copy ADB Command"
              content={buildAdbCommand(url)}
            />
          </ActionPanel.Section>
        </ActionPanel>
      }
    />
  );
}
