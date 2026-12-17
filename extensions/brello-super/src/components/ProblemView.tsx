import { Action, ActionPanel, Detail, Icon } from "@raycast/api";
import { Problem, STORE_URL, appPath } from "../lib/brello";

const HEADINGS: Record<Problem["kind"], string> = {
  missing: "Brello Super Is Needed",
  closed: "Brello Super Needs a Moment",
  off: "This Tool Is Switched Off",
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
            <Action.OpenInBrowser title="Get Brello Super" url={STORE_URL} />
          ) : (
            <Action.Open title="Open Brello Super" target={appPath()} icon={Icon.AppWindow} />
          )}
          {onRetry && <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={onRetry} />}
          {problem.kind !== "missing" && <Action.OpenInBrowser title="About Brello Super" url={STORE_URL} />}
        </ActionPanel>
      }
    />
  );
}
