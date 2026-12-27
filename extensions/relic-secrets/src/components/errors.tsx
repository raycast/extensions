import {
  Action,
  ActionPanel,
  Icon,
  List,
  openExtensionPreferences,
  showToast,
  Toast,
} from "@raycast/api";
import { RelicError, type RelicErrorKind } from "../lib/cli";
import { openInTerminal } from "../lib/terminal";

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
    title: "Log In",
    message: "Finish in your terminal, then try again.",
    args: ["login"],
  },
  no_password: {
    title: "Open Relic",
    message: "Open Relic in your terminal and enter your password, then try again.",
    args: [],
  },
  outdated: {
    title: "Update Relic",
    message: "This extension needs a newer Relic CLI.",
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
  await showToast({
    style: Toast.Style.Failure,
    title,
    message,
    primaryAction: fix && { title: fix.title, onAction: () => openInTerminal(fix.args) },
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
            <Action
              title={fix.title}
              icon={Icon.Terminal}
              onAction={() => openInTerminal(fix.args).catch(showError)}
            />
          )}
          {kind === "not_installed" && (
            <Action.OpenInBrowser title="Open Installation Guide" url={INSTALL_URL} />
          )}
          <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={onRetry} />
          {kind === "not_installed" && (
            <Action
              title="Open Extension Settings"
              icon={Icon.Gear}
              onAction={openExtensionPreferences}
            />
          )}
        </ActionPanel>
      }
    />
  );
}
