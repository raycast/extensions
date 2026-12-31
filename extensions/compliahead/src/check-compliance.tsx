import { useEffect, useState } from "react";
import {
  Action,
  ActionPanel,
  Detail,
  openExtensionPreferences,
} from "@raycast/api";
import { checkComplianceGaps, normalizeWorkspaceRoot } from "./lib/cli-runner";
import { buildStudioOrigin, readStudioPreferences } from "./lib/studio-url";

interface ScanState {
  loading: boolean;
  markdown: string;
}

const HEADER_MD = `# CompliAhead Compliance Gate

Local-first AI compliance & gap verification for **ISO/IEC 42001**, **EU AI Act**, **GDPR**, **NIST AI RMF**, and **C2PA**.`;

const FOOTER_MD = `### Privacy & Scope
- Runs locally via an installed \`compliahead\` binary or isolated Python (\`python3 -I\`) with \`PYTHONSAFEPATH=1\` and \`PYTHONNOUSERSITE=1\`.
- Zero telemetry or external uploads.

*Conformity: NOT CLAIMED.*`;

function formatScanMarkdown(
  scannedPath: string,
  ready: boolean,
  data: Record<string, unknown> | null,
  error: string | null,
  portError: string | null,
): string {
  const sections: string[] = [HEADER_MD];
  if (portError) {
    sections.push(
      `> **Studio Port Configuration Error:** \`${portError}\` — enter an integer from \`1\` to \`65535\` in Extension Preferences.`,
    );
  }
  if (scannedPath) {
    sections.push(`**Workspace:** \`${scannedPath.replace(/`/g, "'")}\``);
  }
  const hasScore = data && typeof data.readiness_score_pct === "number";
  const blockingReasons =
    data && Array.isArray(data.blocking_reasons) ? data.blocking_reasons : [];
  const hasBlockers = blockingReasons.length > 0;
  const score = hasScore ? `${data.readiness_score_pct}%` : "N/A";
  const blockers = hasBlockers
    ? blockingReasons.map((b) => `- ${String(b)}`).join("\n")
    : "";

  if (error === "WORKSPACE_DIRECTORY_NOT_CONFIGURED") {
    sections.push(
      `### Select a Workspace Directory\nOpen **Extension Preferences** and choose the local project directory you want to scan, or pass \`workspaceRoot\` to the **@compliahead** AI tools.`,
    );
  } else if (error === "MISSING_TRUSTED_PYTHON_OR_CLI_BINARY") {
    sections.push(
      `### Local CLI Not Found\nInstall locally with \`pip install compliahead==23.17.0\` or pass a workspace path to the **@compliahead** AI tools.`,
    );
  } else if (hasScore || hasBlockers) {
    const errLine = error
      ? `\n- **Detail:** \`${error.replace(/`/g, "'").slice(0, 400)}\``
      : "";
    sections.push(
      `### Live Scan Status\n- **Ready:** \`${ready ? "YES" : "NO"}\`\n- **Score:** \`${score}\`${errLine}${blockers ? `\n\n**Blocking Reasons**\n${blockers}` : ""}`,
    );
  } else if (error) {
    const snippet = error.replace(/`/g, "'").slice(0, 400);
    sections.push(
      `### Live Scan Status\n- **Ready:** \`NO\`\n- **Score:** \`N/A\`\n- **Detail:** \`${snippet}\``,
    );
  } else {
    sections.push(
      `### Live Scan Status\n- **Ready:** \`${ready ? "YES" : "NO"}\`\n- **Score:** \`${score}\``,
    );
  }
  sections.push(FOOTER_MD);
  return sections.join("\n\n");
}

export default function Command() {
  const prefs = readStudioPreferences();
  const workspaceRoot = normalizeWorkspaceRoot(prefs.workspaceRoot);
  const origin = buildStudioOrigin("localhost", prefs.studioPort);
  const portError = origin.ok ? null : origin.error;
  const studioUrl = origin.ok ? `${origin.origin}?tab=readiness` : null;
  const osLayerUrl = origin.ok ? `${origin.origin}os-layer` : null;

  const [state, setState] = useState<ScanState>({
    loading: true,
    markdown: `${HEADER_MD}\n\nRunning local compliance check...\n\n${FOOTER_MD}`,
  });

  useEffect(() => {
    let active = true;
    checkComplianceGaps(workspaceRoot)
      .then((res) => {
        if (!active) return;
        setState({
          loading: false,
          markdown: formatScanMarkdown(
            workspaceRoot,
            res.ready,
            res.data,
            res.error,
            portError,
          ),
        });
      })
      .catch((err: unknown) => {
        if (!active) return;
        setState({
          loading: false,
          markdown: formatScanMarkdown(
            workspaceRoot,
            false,
            null,
            err instanceof Error ? err.message : String(err),
            portError,
          ),
        });
      });
    return () => {
      active = false;
    };
  }, [workspaceRoot, portError]);

  return (
    <Detail
      isLoading={state.loading}
      markdown={state.markdown}
      actions={
        <ActionPanel>
          <Action
            title="Configure Workspace Directory"
            onAction={openExtensionPreferences}
          />
          {studioUrl && (
            <Action.OpenInBrowser
              title="Open Compliance Studio"
              url={studioUrl}
            />
          )}
          {osLayerUrl && (
            <Action.OpenInBrowser title="Open Guardian View" url={osLayerUrl} />
          )}
          <Action.OpenInBrowser
            title="Open Documentation"
            url="https://compliahead.org"
          />
        </ActionPanel>
      }
    />
  );
}
