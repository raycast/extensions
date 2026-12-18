import {
  Action,
  ActionPanel,
  Clipboard,
  Icon,
  Image,
  List,
  Toast,
  launchCommand,
  LaunchType,
  showHUD,
  showToast,
} from "@raycast/api";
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
  "bad-request":
    "The API rejected the request parameters — adjust the form inputs (e.g. tailnet-owned auth keys require tags).",
  "write-blocked":
    "Write Protection is on — flip it in the “Toggle Write Protection” command or preferences if this write is intended.",
  "rate-limit": "Wait a moment and retry; menu bar/status polling is already throttled.",
  network: "Check internet connectivity to the Tailscale API.",
  parse: "tscli output shape changed — the adapter needs an update for this tscli version.",
};

/**
 * Recovery launches (`doctor`, `report-issue`, …) throw when the destination
 * command is disabled, not installed, or missing — so a launch that fails would
 * otherwise leave the user with nothing on screen. Await it and surface the
 * failure as a handled toast.
 */
export async function launchRecoveryCommand(name: string, title: string): Promise<void> {
  try {
    await launchCommand({ name, type: LaunchType.UserInitiated });
  } catch (e) {
    await showToast({ style: Toast.Style.Failure, title, message: String(e) });
  }
}

/**
 * The standard error action set (COMPARISON A4/A5/A6): Try Again (optional, when
 * `onRetry` is given), Run Doctor, Copy Error, Report Issue / Feedback. Rendered
 * as an array so callers can splice it into any `ActionPanel` — one definition
 * shared by the root error view and write-failure states.
 */
export function errorDiagnosisActions(error: unknown, onRetry?: () => Promise<void> | void) {
  const te = error instanceof TscliError ? error : undefined;
  const diagnostic = te ? te.toDiagnostic() : String(error);

  const actions = [
    ...(onRetry ? [<Action key="try-again" title="Try Again" icon={Icon.ArrowClockwise} onAction={onRetry} />] : []),
    <Action
      key="run-doctor"
      title="Run Doctor"
      icon={Icon.Wrench}
      onAction={() => launchRecoveryCommand("doctor", "Could not run Doctor")}
    />,
    <Action
      key="copy-error"
      title="Copy Error"
      icon={Icon.Clipboard}
      onAction={async () => {
        await Clipboard.copy(diagnostic);
        await showHUD("Diagnostic copied");
      }}
    />,
    <Action
      key="report-issue"
      title="Report Issue / Feedback"
      icon={Icon.Bubble}
      onAction={async () => {
        await stashFeedbackError(feedbackErrorFrom(error));
        await launchRecoveryCommand("report-issue", "Could not open Report Issue");
      }}
    />,
  ];

  return actions;
}

/**
 * Unified error view with the official error actions (COMPARISON A4/A5/A6):
 * Try Again (refresh), Run Doctor, Copy Error, Report Issue / Feedback.
 */
export function ErrorList(props: { error: unknown; onRetry: () => void; originalTitle?: string }) {
  const { error, onRetry, originalTitle } = props;
  const te = error instanceof TscliError ? error : undefined;
  const message = te?.message ?? String(error);
  const hint = te?.hint ?? (te ? KIND_HINT[te.kind] : undefined);

  return (
    <List searchBarPlaceholder="Filter error details…">
      <List.Section title={originalTitle ? `${originalTitle} — error` : "Error"}>
        <List.Item
          title={message.split("\n")[0].slice(0, 90)}
          subtitle={hint ?? "Run doctor or copy the full diagnostic for troubleshooting."}
          icon={KIND_ICON[te?.kind ?? "unknown"] ?? Icon.ExclamationMark}
          actions={<ActionPanel>{errorDiagnosisActions(error, onRetry)}</ActionPanel>}
        />
        {te?.stderr && (
          <List.Item
            title="stderr"
            subtitle={te.stderr.split("\n")[0]?.slice(0, 90)}
            accessories={[{ text: `${te.kind}` }]}
          />
        )}
      </List.Section>
    </List>
  );
}
