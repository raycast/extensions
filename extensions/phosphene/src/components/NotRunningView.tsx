import { Action, ActionPanel, Detail, Icon, open, openExtensionPreferences, showToast, Toast } from "@raycast/api";
import {
  findInstalledPhospheneApp,
  hasPinokioPhospheneInstall,
  PHOSPHENE_BENCHMARKS_URL,
  PHOSPHENE_DOCS_URL,
  PHOSPHENE_DOWNLOAD_DISPLAY,
  PHOSPHENE_DOWNLOAD_URL,
  PHOSPHENE_HOMEBREW_COMMAND,
  PHOSPHENE_SITE_URL,
} from "../lib/phosphene";

export interface NotRunningViewProps {
  errorMessage?: string;
  onRetry: () => void;
}

export function NotRunningView({ errorMessage, onRetry }: NotRunningViewProps) {
  const appPath = findInstalledPhospheneApp();
  const hasPinokio = hasPinokioPhospheneInstall();
  const isInstalled = Boolean(appPath || hasPinokio);

  const markdown = isInstalled
    ? [
        "# Open Phosphene to Start Rendering Offline",
        "",
        errorMessage || "Phosphene is installed on this Mac, and no local Studio server is currently running.",
        "",
        "1. Launch **Phosphene** (native Mac app or Pinokio).",
        "2. Wait a couple of seconds for the local MLX server (`127.0.0.1`) to register in `~/.phosphene/servers/`.",
        "3. Press **Retry Connection** below.",
        "",
        "Everything runs 100% locally on Apple Silicon unified memory. No media, prompts, or API keys ever leave your Mac.",
      ].join("\n")
    : [
        "# Install Phosphene for Offline AI Video, Images, Speech & Music",
        "",
        "Phosphene is a free, MIT open-source creative studio that runs AI video (with synchronized sound), Ideogram 4.6 typography & photo editing, Ming-Image 0.2 transparent RGBA stills, FLUX 3 Klein, Qwen3-TTS speech, and ACE Music V1.5 songs offline on Apple Silicon Macs (M1 to M6, 8 GB to 512 GB unified memory).",
        "",
        "### Quick Setup",
        `- **Download Signed Mac App (.dmg):** [${PHOSPHENE_DOWNLOAD_DISPLAY}](${PHOSPHENE_DOWNLOAD_URL})`,
        `- **Or install with Homebrew:** \`${PHOSPHENE_HOMEBREW_COMMAND}\``,
        "",
        "### Helpful Resources",
        `- [Phosphene Official Site](${PHOSPHENE_SITE_URL})`,
        `- [5,000-Mac Apple Silicon MLX Benchmarks](${PHOSPHENE_BENCHMARKS_URL})`,
        `- [Agent Tools, CLI & Local HTTP API Docs](${PHOSPHENE_DOCS_URL})`,
      ].join("\n");

  async function handleLaunchApp() {
    if (!appPath) {
      return;
    }
    const toast = await showToast({
      style: Toast.Style.Animated,
      title: "Launching Phosphene.app...",
    });
    try {
      await open(appPath);
      toast.style = Toast.Style.Success;
      toast.title = "Launched Phosphene.app";
      toast.message = "Press Retry Connection once Studio opens.";
    } catch (err) {
      toast.style = Toast.Style.Failure;
      toast.title = "Could not open Phosphene.app";
      toast.message = err instanceof Error ? err.message : String(err);
    }
  }

  return (
    <Detail
      markdown={markdown}
      actions={
        <ActionPanel>
          {appPath ? (
            <>
              <Action title="Launch Phosphene" icon={Icon.Play} onAction={handleLaunchApp} />
              <Action title="Retry Connection" icon={Icon.ArrowClockwise} onAction={onRetry} />
              <Action.OpenInBrowser title="Download Latest Phosphene for Mac" url={PHOSPHENE_DOWNLOAD_URL} />
            </>
          ) : (
            <>
              <Action.OpenInBrowser
                title="Download Phosphene for Mac"
                icon={Icon.Download}
                url={PHOSPHENE_DOWNLOAD_URL}
              />
              <Action title="Retry Connection" icon={Icon.ArrowClockwise} onAction={onRetry} />
              <Action.CopyToClipboard title="Copy Homebrew Install Command" content={PHOSPHENE_HOMEBREW_COMMAND} />
            </>
          )}
          <ActionPanel.Section title="Documentation & Preferences">
            <Action.OpenInBrowser title="Open Phosphene Website" url={PHOSPHENE_SITE_URL} />
            <Action.OpenInBrowser title="Open Apple Silicon Benchmarks" url={PHOSPHENE_BENCHMARKS_URL} />
            <Action.OpenInBrowser title="Open Agent Tools & API Guide" url={PHOSPHENE_DOCS_URL} />
            <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
          </ActionPanel.Section>
        </ActionPanel>
      }
    />
  );
}
