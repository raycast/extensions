import { Action, ActionPanel, Color, Icon, Image, List, openExtensionPreferences } from "@raycast/api";
import { MIN_TSCLI_VERSION, TscliError, resetDiscovery } from "../api/tscli";
import { errorDiagnosisActions, launchRecoveryCommand } from "./diagnosis";

const PROJECT_URL = "https://github.com/skyjia/tscli-raycast";
const TSCLI_URL = "https://github.com/jaxxstorm/tscli";
const BREW_INSTALL = "brew tap jaxxstorm/tap && brew install tscli";
const MIN_VERSION_STR = `${MIN_TSCLI_VERSION.major}.${MIN_TSCLI_VERSION.minor}.${MIN_TSCLI_VERSION.patch}`;

/**
 * First-run / broken-environment guide (FR-C6). Rendered by ErrorList instead of
 * the generic error view when a command fails with `binary-missing`, `version`,
 * or `auth` — the classic cold-start wall (tscli not installed, wrong configured
 * path, too-old binary, or missing credentials).
 *
 * Row states are *inferred from the error kind* rather than probed: in passive
 * mode the guide only ever appears right after a real command ran, so the failed
 * call is itself the probe (binary-missing ⇒ row 1 fail, others unproven;
 * version ⇒ row 2 fail; auth ⇒ row 1 ok + row 3 fail). The version row is never
 * inferred OK — command paths don't run the version gate (doctor owns it).
 * Un-related rows show "not checked" with actions that run through the normal
 * command path — never a new spawn type.
 */

type GuideState = "ok" | "fail" | "unknown";

// tintColor objects, not bare enum members — plain icons render in the theme's
// monochrome and the state color is the whole point of a checklist row.
const STATE_ICON: Record<GuideState, Image.ImageLike> = {
  ok: { source: Icon.CheckCircle, tintColor: Color.Green },
  fail: { source: Icon.XMarkCircle, tintColor: Color.Red },
  unknown: { source: Icon.QuestionMark, tintColor: Color.SecondaryText },
};

function stateWord(s: GuideState): string {
  return s === "ok" ? "OK" : s === "fail" ? "needs action" : "not checked";
}

export function SetupGuide({ error, onRetry }: { error: TscliError; onRetry: () => void }) {
  const kind = error.kind;
  const prefBad = kind === "binary-missing" && error.message.includes("configured path");
  const install: GuideState = kind === "binary-missing" ? "fail" : "ok";
  // "fail" only from a real version-kind error; command paths never run the
  // version gate (doctor owns it), so this row is fail-or-unknown — claiming
  // OK here would overstate what the failed call proved.
  const version: GuideState = kind === "version" ? "fail" : "unknown";
  const creds: GuideState = kind === "auth" ? "fail" : "unknown";

  const redetect = () => {
    resetDiscovery();
    onRetry();
  };

  return (
    // No navigationTitle: ErrorList renders this as a command's root view
    // (Raycast shows the command title there); pushed call sites must not reuse it either.
    <List searchBarPlaceholder="Filter setup steps…">
      <List.Section title="Environment check">
        <List.Item
          title={`1 · tscli installed & discoverable — ${stateWord(install)}`}
          subtitle={
            install === "fail"
              ? prefBad
                ? "The configured tscli Path does not exist — fix it, or clear it to auto-detect"
                : `No tscli binary found (>= ${MIN_VERSION_STR} required)`
              : "The tscli binary was discovered and executed"
          }
          icon={STATE_ICON[install]}
          actions={
            <ActionPanel>
              <Action.CopyToClipboard title={`Copy: ${BREW_INSTALL}`} content={BREW_INSTALL} icon={Icon.Clipboard} />
              {prefBad && (
                <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
              )}
              <Action title="Re-Detect" icon={Icon.ArrowClockwise} onAction={redetect} />
              <Action.Open title="Open Tscli on GitHub" target={TSCLI_URL} icon={Icon.Globe} />
            </ActionPanel>
          }
        />
        <List.Item
          title={`2 · Version >= ${MIN_VERSION_STR} — ${stateWord(version)}`}
          subtitle={
            version === "fail"
              ? error.message.split("\n")[0].slice(0, 90)
              : "Not verified on this call — 'Check Version (Doctor)' runs the version baseline probe"
          }
          icon={STATE_ICON[version]}
          actions={
            <ActionPanel>
              <Action.CopyToClipboard
                title="Copy: Brew Upgrade Tscli"
                content="brew upgrade tscli"
                icon={Icon.Clipboard}
              />
              <Action
                title="Check Version (Doctor)"
                icon={Icon.Wrench}
                onAction={() => void launchRecoveryCommand("doctor", "Could not run Doctor")}
              />
            </ActionPanel>
          }
        />
        <List.Item
          title={`3 · Tailscale credentials — ${stateWord(creds)}`}
          subtitle={
            creds === "fail"
              ? (error.hint ??
                "tscli could not authenticate — configure an API key via `tscli config setup` (~/.tscli.yaml)")
              : "Not verified yet — 'Check now' runs the Status command"
          }
          icon={STATE_ICON[creds]}
          actions={
            <ActionPanel>
              <Action.CopyToClipboard
                title="Copy: Tscli Config Setup"
                content="tscli config setup"
                icon={Icon.Clipboard}
              />
              <Action
                title="Check Now"
                icon={Icon.Wrench}
                onAction={() => void launchRecoveryCommand("status", "Could not run Status")}
              />
              <Action.Open title="Open Tscli README" target={TSCLI_URL} icon={Icon.Globe} />
            </ActionPanel>
          }
        />
      </List.Section>
      <List.Section title="Guides & diagnostics">
        <List.Item
          title="Full setup guide (GitHub README)"
          subtitle="Install, credentials, the GUI-env pitfall, OAuth scopes, verification"
          icon={Icon.Book}
          actions={
            <ActionPanel>
              <Action.Open title="Open on GitHub" target={PROJECT_URL} icon={Icon.Globe} />
            </ActionPanel>
          }
        />
        <List.Item
          title="Note: shell `export` vars are invisible to Raycast"
          subtitle="GUI apps get the macOS launchd environment — prefer `tscli config setup` (writes ~/.tscli.yaml), or `launchctl setenv TAILSCALE_API_KEY …`"
          icon={Icon.Info}
        />
        <List.Item
          title="Original error"
          subtitle={error.message.split("\n")[0].slice(0, 90)}
          accessories={[{ text: kind }]}
          actions={<ActionPanel>{errorDiagnosisActions(error, redetect)}</ActionPanel>}
        />
        {error.stderr && <List.Item title="stderr" subtitle={error.stderr.split("\n")[0]?.slice(0, 90)} />}
      </List.Section>
    </List>
  );
}
