import { Action, ActionPanel, Clipboard, Detail, Icon, launchCommand, LaunchType, showHUD } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { ErrorList } from "./components/ErrorList";
import {
  BUG_TEMPLATE_URL,
  FEATURE_TEMPLATE_URL,
  NEW_ISSUE_URL,
  PR_URL,
  REPO_URL,
  buildFeedbackContext,
  clearFeedbackError,
  readFeedbackError,
} from "./lib/feedback";

/**
 * N20 / FR-B10 — feedback channel + privacy-safe diagnostic context.
 *
 * Collects the context needed to triage a problem (versions, OS, Write
 * Protection / Surge state, error kind + sanitized command) and renders it for
 * the user to COPY into a GitHub issue or PR. Nothing is uploaded automatically
 * (NFR-5). Real identifiers are excluded; raw error text stays in the local
 * "Copy Error" / doctor diagnostics for manual redaction. Read-only.
 */
export default function ReportIssue() {
  const { data, isLoading, error, revalidate } = usePromise(async () => {
    const err = await readFeedbackError();
    return { markdown: await buildFeedbackContext(err), hasError: !!err };
  }, []);

  if (error) return <ErrorList error={error} onRetry={() => void revalidate()} originalTitle="Report Issue" />;
  if (isLoading || !data) return <Detail markdown="Collecting diagnostic context…" />;

  return (
    <Detail
      markdown={data.markdown}
      actions={
        <ActionPanel>
          <Action
            title="Copy Diagnostic Context"
            icon={Icon.Clipboard}
            onAction={async () => {
              await Clipboard.copy(data.markdown);
              await showHUD("Diagnostic context copied — paste it into your issue");
            }}
          />
          <ActionPanel.Section title="Open GitHub">
            <Action.OpenInBrowser title="Report a Bug" url={BUG_TEMPLATE_URL} icon={Icon.ExclamationMark} />
            <Action.OpenInBrowser title="Request a Feature" url={FEATURE_TEMPLATE_URL} icon={Icon.LightBulb} />
            <Action.OpenInBrowser title="New Issue (Chooser)" url={NEW_ISSUE_URL} icon={Icon.Globe} />
            <Action.OpenInBrowser title="Open Pull Requests" url={PR_URL} icon={Icon.Code} />
          </ActionPanel.Section>
          <ActionPanel.Section title="More">
            <Action
              title="Copy Repository URL"
              icon={Icon.Link}
              onAction={async () => {
                await Clipboard.copy(REPO_URL);
                await showHUD("Repository URL copied");
              }}
            />
            <Action
              title="Run Doctor"
              icon={Icon.Wrench}
              onAction={() => launchCommand({ name: "doctor", type: LaunchType.UserInitiated })}
            />
            {data.hasError && (
              <Action
                title="Clear Captured Error Context"
                icon={Icon.Trash}
                style={Action.Style.Destructive}
                onAction={async () => {
                  await clearFeedbackError();
                  await revalidate();
                  await showHUD("Captured error context cleared");
                }}
              />
            )}
            <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={() => void revalidate()} />
          </ActionPanel.Section>
        </ActionPanel>
      }
    />
  );
}
