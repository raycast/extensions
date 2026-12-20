import { Action, ActionPanel, Detail, Icon, openExtensionPreferences, showToast, Toast, Keyboard } from "@raycast/api";
import { openTerminalCommand, quotePosixArg } from "../lib/terminal";

const INSTALL_COMMAND = "curl -fsSL https://downloads.npass.app/cli/install.sh | bash";

export type SetupMode = "cli-missing" | "consent-required" | "unauthenticated";

interface SetupViewProps {
  mode: SetupMode;
  cliPath?: string;
  onRetry: () => void;
}

async function runInTerminal(args: string[], label: string): Promise<void> {
  try {
    await openTerminalCommand(args, { closeOnExit: true });
    await showToast({ style: Toast.Style.Success, title: `Opened Terminal for ${label}` });
  } catch (error) {
    await showToast({
      style: Toast.Style.Failure,
      title: "Could not open Terminal",
      message: error instanceof Error ? error.message : String(error),
    });
  }
}

export function SetupView({ mode, cliPath, onRetry }: SetupViewProps) {
  const binary = cliPath ?? "np";

  if (mode === "cli-missing") {
    const markdown = [
      "# NordPass CLI Not Found",
      "",
      "This extension uses NordPass's official command-line interface (`np`) to access your vault securely without exporting plaintext passwords.",
      "",
      "## Install",
      "Run this in Terminal:",
      "```bash",
      INSTALL_COMMAND,
      "```",
      "",
      "If `np` is already installed in a custom location, set **NordPass CLI Path** in extension preferences.",
    ].join("\n");

    return (
      <Detail
        markdown={markdown}
        actions={
          <ActionPanel>
            <Action.CopyToClipboard title="Copy Install Command" content={INSTALL_COMMAND} icon={Icon.Clipboard} />
            <Action
              title="Retry"
              icon={Icon.ArrowClockwise}
              shortcut={Keyboard.Shortcut.Common.Refresh}
              onAction={onRetry}
            />
            <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
          </ActionPanel>
        }
      />
    );
  }

  if (mode === "consent-required") {
    const consentCmd = `${quotePosixArg(binary)} consent`;
    const markdown = [
      "# One-Time Privacy Consent Needed",
      "",
      "The NordPass CLI asks a one-time interactive question (`Share usage data?` / `Share marketing data?`) before running commands non-interactively.",
      "",
      "Press **Enter** to open Terminal and run:",
      "```bash",
      consentCmd,
      "```",
      "",
      "Answer `Yes` or `No` to both prompts, then come back and press **Refresh Status**.",
    ].join("\n");

    return (
      <Detail
        markdown={markdown}
        actions={
          <ActionPanel>
            <Action
              title="Run Privacy Consent in Terminal"
              icon={Icon.Terminal}
              onAction={() => runInTerminal([binary, "consent"], "np consent")}
            />
            <Action.CopyToClipboard title="Copy Consent Command" content={consentCmd} icon={Icon.Clipboard} />
            <Action
              title="Refresh Status"
              icon={Icon.ArrowClockwise}
              shortcut={Keyboard.Shortcut.Common.Refresh}
              onAction={onRetry}
            />
          </ActionPanel>
        }
      />
    );
  }

  const signinCmd = `${quotePosixArg(binary)} signin`;
  const markdown = [
    "# Sign In to NordPass",
    "",
    "Press **Enter** to open Terminal and complete the one-time browser sign-in:",
    "```bash",
    signinCmd,
    "```",
    "",
    "Once signed in, let `np signin` finish and return to your shell prompt (press `Ctrl+C` in Terminal if it stays open), then return to Raycast and select **Refresh Status** (or press `⌘ R`).",
  ].join("\n");

  return (
    <Detail
      markdown={markdown}
      actions={
        <ActionPanel>
          <Action
            title="Open Sign-In in Terminal"
            icon={Icon.Terminal}
            onAction={() => runInTerminal([binary, "signin"], "np signin")}
          />
          <Action.CopyToClipboard title="Copy Sign-In Command" content={signinCmd} icon={Icon.Clipboard} />
          <Action
            title="Refresh Status"
            icon={Icon.ArrowClockwise}
            shortcut={Keyboard.Shortcut.Common.Refresh}
            onAction={onRetry}
          />
          <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
        </ActionPanel>
      }
    />
  );
}
