import { Action, ActionPanel, Icon, List, openExtensionPreferences } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { RelicError, type RelicErrorKind } from "../lib/cli";
import { copyCommand } from "../lib/terminal";

const INSTALL_URL = "https://docs.withrelic.com/introduction#installation";

const TITLES: Record<RelicErrorKind, string> = {
  not_installed: "Relic CLI Not Found",
  not_logged_in: "Not Logged In",
  no_password: "Password Needed",
  outdated: "Update Relic",
  timeout: "Relic Did Not Answer",
  failed: "Something Went Wrong",
};

/** What the terminal must do before a retry can work. */
const FIXES: Partial<Record<RelicErrorKind, { title: string; message: string; args: string[] }>> = {
  not_logged_in: {
    title: "Copy Login Command",
    message: "Run relic login in your terminal, then try again.",
    args: ["login"],
  },
  no_password: {
    title: "Copy Command",
    message: "Run relic in your terminal and enter your password, then try again.",
    args: [],
  },
  outdated: {
    title: "Copy Update Command",
    message: "Run relic upgrade in your terminal, then try again.",
    args: ["upgrade"],
  },
};

function describe(error: unknown): { kind: RelicErrorKind; title: string; message: string } {
  const kind = error instanceof RelicError ? error.kind : "failed";
  const message = error instanceof Error ? error.message : String(error);
  return { kind, title: TITLES[kind], message: FIXES[kind]?.message ?? message };
}

export async function showError(error: unknown): Promise<void> {
  const { kind, title, message } = describe(error);
  const fix = FIXES[kind];
  await showFailureToast(error, {
    title,
    message,
    primaryAction: fix && { title: fix.title, onAction: () => copyCommand(fix.args) },
  });
}

interface ErrorViewProps {
  error: unknown;
  onRetry: () => void;
}

export function ErrorView({ error, onRetry }: ErrorViewProps) {
  const { kind, title, message } = describe(error);
  const fix = FIXES[kind];
  return (
    <List.EmptyView
      icon={Icon.ExclamationMark}
      title={title}
      description={message}
      actions={
        <ActionPanel>
          {fix && (
            <Action title={fix.title} icon={Icon.Clipboard} onAction={() => copyCommand(fix.args).catch(showError)} />
          )}
          {kind === "not_installed" && (
            <Action.OpenInBrowser title="Open Installation Guide" icon={Icon.Globe} url={INSTALL_URL} />
          )}
          <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={onRetry} />
          {kind === "not_installed" && (
            <Action title="Open Extension Settings" icon={Icon.Gear} onAction={openExtensionPreferences} />
          )}
        </ActionPanel>
      }
    />
  );
}
