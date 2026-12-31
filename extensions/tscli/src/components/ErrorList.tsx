import { ActionPanel, Icon, Image, List } from "@raycast/api";
import { SETUP_GUIDE_KINDS, TscliError } from "../api/tscli";
import { SetupGuide } from "./SetupGuide";
import { errorDiagnosisActions, launchRecoveryCommand } from "./diagnosis";

// Shared diagnosis helpers live in ./diagnosis (SetupGuide uses them too);
// re-exported here so existing call sites keep their import path.
export { errorDiagnosisActions, launchRecoveryCommand };
export const GUIDE_KINDS: string[] = [...SETUP_GUIDE_KINDS];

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
  "binary-missing": "Install tscli (`brew tap jaxxstorm/tap && brew install tscli`) or set the tscli Path preference.",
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
 * Unified error view: cold-start setup failures (missing binary / configured
 * path, old version, missing credentials) route to the guided SetupChecklist;
 * everything else renders the standard error items with the official actions
 * (COMPARISON A4/A5/A6): Try Again (refresh), Run Doctor, Copy Error, Report
 * Issue / Feedback.
 */
export function ErrorList(props: { error: unknown; onRetry: () => void; originalTitle?: string }) {
  const { error, onRetry, originalTitle } = props;
  const te = error instanceof TscliError ? error : undefined;
  if (te && GUIDE_KINDS.includes(te.kind)) return <SetupGuide error={te} onRetry={onRetry} />;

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
