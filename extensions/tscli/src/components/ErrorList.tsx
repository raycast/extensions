import { Action, ActionPanel, Clipboard, Icon, Image, List, launchCommand, LaunchType, showHUD } from "@raycast/api";
import { TscliError } from "../api/tscli";
import { feedbackErrorFrom, stashFeedbackError } from "../lib/feedback";

const KIND_ICON: Record<string, Image.ImageLike> = {
  "binary-missing": Icon.Terminal,
  auth: Icon.Key,
  "bad-request": Icon.Xmark,
  "write-blocked": Icon.Lock,
  "not-found": Icon.MagnifyingGlass,
  "rate-limit": Icon.Clock,
  network: Icon.ArrowRight,
  parse: Icon.Code,
  version: Icon.Code,
  unknown: Icon.ExclamationMark,
};

const KIND_HINT: Record<string, string> = {
  "binary-missing": "Install tscli (brew install tscli) or set the tscli Path preference.",
  auth: "Configure credentials for tscli (env TAILSCALE_API_KEY or `tscli config setup`), then retry.",
  "bad-request": "The API rejected the request parameters — adjust the form inputs (e.g. tailnet-owned auth keys require tags).",
  "write-blocked": "Write Protection is on — flip it in the “Toggle Write Protection” command or preferences if this write is intended.",
  "rate-limit": "Wait a moment and retry; menu bar/status polling is already throttled.",
  network: "Check internet connectivity to the Tailscale API.",
  parse: "tscli output shape changed — update the adapter (see docs/COMPARISON.md §4).",
};

/**
 * Unified error view with the official error actions (COMPARISON A4/A5/A6):
 * Try Again (refresh), Run Doctor, Copy Error.
 */
export function ErrorList(props: { error: unknown; onRetry: () => void; originalTitle?: string }) {
  const { error, onRetry, originalTitle } = props;
  const te = error instanceof TscliError ? error : undefined;
  const message = te?.message ?? String(error);
  const hint = te?.hint ?? (te ? KIND_HINT[te.kind] : undefined);
  const diagnostic = te ? te.toDiagnostic() : String(error);

  return (
    <List>
      <List.Section title={originalTitle ? `${originalTitle} — error` : "Error"}>
        <List.Item
          title={message.split("\n")[0].slice(0, 90)}
          subtitle={hint ?? "Run doctor or copy the full diagnostic for troubleshooting."}
          icon={KIND_ICON[te?.kind ?? "unknown"] ?? Icon.ExclamationMark}
          actions={
            <ActionPanel>
              <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={onRetry} />
              <Action
                title="Run Doctor"
                icon={Icon.Wrench}
                onAction={() => launchCommand({ name: "doctor", type: LaunchType.UserInitiated })}
              />
              <Action
                title="Copy Error"
                icon={Icon.Clipboard}
                onAction={async () => {
                  await Clipboard.copy(diagnostic);
                  await showHUD("Diagnostic copied");
                }}
              />
              <Action
                title="Report Issue / Feedback"
                icon={Icon.Bubble}
                onAction={async () => {
                  await stashFeedbackError(feedbackErrorFrom(error));
                  launchCommand({ name: "report-issue", type: LaunchType.UserInitiated });
                }}
              />
            </ActionPanel>
          }
        />
        {te?.stderr && (
          <List.Item title="stderr" subtitle={te.stderr.split("\n")[0]?.slice(0, 90)} accessories={[{ text: `${te.kind}` }]} />
        )}
      </List.Section>
    </List>
  );
}
