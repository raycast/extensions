import { Action, ActionPanel, Detail, Icon } from "@raycast/api";
import { appPath } from "../lib/brello";
import { Problem, STORE_URL } from "../lib/helper";

const HEADINGS: Record<Problem["kind"], string> = {
  missing: "Brello Is Needed",
  outdated: "Update Brello",
  unlicensed: "Brello Needs a License",
  off: "Turn On AI Apps in Brello",
  failed: "That Didn't Work",
};

/** One clear message, and the way out that fits it. */
export function ProblemView({ problem, onRetry }: { problem: Problem; onRetry?: () => void }) {
  const markdown = `# ${HEADINGS[problem.kind]}\n\n${problem.message}`;
  return (
    <Detail
      markdown={markdown}
      actions={
        <ActionPanel>
          {problem.kind === "missing" ? (
            <Action.OpenInBrowser title="Get Brello" url={STORE_URL} />
          ) : (
            <Action.Open title="Open Brello" target={appPath()} icon={Icon.AppWindow} />
          )}
          {onRetry && <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={onRetry} />}
          {problem.kind !== "missing" && <Action.OpenInBrowser title="About Brello" url={STORE_URL} />}
        </ActionPanel>
      }
    />
  );
}
