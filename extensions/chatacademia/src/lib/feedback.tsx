import { Action, ActionPanel, Icon, List, Toast, open, showToast } from "@raycast/api";
import { APP_ORIGIN } from "./config";
import { ChatAcademiaError } from "./mcp-protocol";
import { signOut } from "./auth";
import { errorDetail, errorTitle } from "./errors";

export { errorMessage } from "./errors";

// Plan and credit problems link to the ChatAcademia app, where the user can
// start a trial or manage the account. No prices are shown here.
export function needsAccountAction(error: unknown): boolean {
  return error instanceof ChatAcademiaError && (error.kind === "plan" || error.kind === "credits");
}

export async function showError(error: unknown, title?: string) {
  await showToast({
    style: Toast.Style.Failure,
    title: title ?? errorTitle(error),
    message: errorDetail(error),
    primaryAction: needsAccountAction(error)
      ? { title: "Open ChatAcademia", onAction: () => open(APP_ORIGIN) }
      : error instanceof ChatAcademiaError && error.kind === "auth"
        ? { title: "Sign Out", onAction: () => signOut() }
        : undefined,
  });
}

export function ErrorEmptyView(props: { error: unknown; onRetry?: () => void }) {
  return (
    <List.EmptyView
      icon={needsAccountAction(props.error) ? Icon.Lock : Icon.Warning}
      title={errorTitle(props.error)}
      description={errorDetail(props.error)}
      actions={
        <ActionPanel>
          {needsAccountAction(props.error) && <Action.OpenInBrowser title="Open ChatAcademia" url={APP_ORIGIN} />}
          {props.onRetry && <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={props.onRetry} />}
          <Action
            title="Sign out"
            icon={Icon.Logout}
            style={Action.Style.Destructive}
            onAction={async () => {
              await signOut();
              await showToast({ style: Toast.Style.Success, title: "Signed out of ChatAcademia" });
            }}
          />
        </ActionPanel>
      }
    />
  );
}
