import {
  Action,
  ActionPanel,
  Detail,
  Icon,
  Keyboard,
  launchCommand,
  LaunchType,
  openExtensionPreferences,
} from "@raycast/api";
import { ComponentType, useCallback, useEffect, useState } from "react";
import { cachedSnapshot, fetchSnapshot } from "../lib/store";
import {
  DOWNLOAD_URL,
  INSTALL_URL,
  installProblem,
  SETUP_COMMAND,
  setupProblemFrom,
  type SetupProblem,
} from "../lib/setup";

const INSTALL_MARKDOWN = `
![RemCTL](icon.png?raycast-width=80&raycast-height=80)

# Install RemCTL

This extension works through **RemCTL**, a free and open-source app for Apple Reminders. It needs RemCTL 2.8 or later and macOS 14 or later.

1. Download **RemCTL-arm64.dmg** from RemCTL's latest release.
2. Open it and double-click **Install RemCTL**. The installer asks for your Mac password once, then walks you through Reminders access.
3. Come back here and press **⌘R** to check again.

On an Intel Mac, build RemCTL from source with the install guide.
`;

function setupMarkdown(message: string) {
  return `
![RemCTL](icon.png?raycast-width=80&raycast-height=80)

# Finish Setting Up RemCTL

RemCTL is installed, but it can't reach Reminders yet.

> ${message.replace(/\n+/g, " ")}

Open Terminal and run \`${SETUP_COMMAND}\`. It picks up setup where it stopped and walks you through each permission RemCTL needs. Then come back here and press **⌘R**.

**RemCTL Status** shows the full health report.
`;
}

/** The first screen when RemCTL is missing or not ready: what to do, and a link, instead of an error. */
export function SetupScreen({ problem, onRetry }: { problem: SetupProblem; onRetry: () => void }) {
  const install = problem.kind === "install";
  return (
    <Detail
      navigationTitle={install ? "Install RemCTL" : "Finish Setting Up RemCTL"}
      markdown={install ? INSTALL_MARKDOWN : setupMarkdown(problem.message)}
      actions={
        <ActionPanel>
          {install ? (
            <>
              <Action.OpenInBrowser title="Download RemCTL" icon={Icon.Download} url={DOWNLOAD_URL} />
              <Action.OpenInBrowser title="Open Install Guide" icon={Icon.Book} url={INSTALL_URL} />
            </>
          ) : (
            <>
              <Action.CopyToClipboard title={`Copy "${SETUP_COMMAND}"`} content={SETUP_COMMAND} />
              <Action
                title="Open RemCTL Status"
                icon={Icon.Heartbeat}
                onAction={() => launchCommand({ name: "remctl-status", type: LaunchType.UserInitiated })}
              />
              <Action.OpenInBrowser title="Open Install Guide" icon={Icon.Book} url={INSTALL_URL} />
            </>
          )}
          <Action
            title="Check Again"
            icon={Icon.ArrowClockwise}
            shortcut={Keyboard.Shortcut.Common.Refresh}
            onAction={onRetry}
          />
          <Action title="Set RemCTL Path…" icon={Icon.Gear} onAction={openExtensionPreferences} />
        </ActionPanel>
      }
    />
  );
}

/**
 * Wrap a view command so it shows a setup screen, not an error, when RemCTL is missing or not ready.
 * Readiness is probed with one snapshot read, and only when there is no cached snapshot yet
 * (a first run), so later launches stay instant. RemCTL Status skips the probe: it reports readiness itself.
 */
export function withRemctl<P extends object>(Command: ComponentType<P>, { probe = true } = {}) {
  return function RemctlGate(props: P) {
    const [problem, setProblem] = useState(installProblem);
    const [ready, setReady] = useState(() => !probe || cachedSnapshot() !== undefined);

    const check = useCallback(async () => {
      const missing = installProblem();
      setProblem(missing);
      if (missing || !probe) return;
      try {
        await fetchSnapshot();
        setReady(true);
      } catch (error) {
        // Ordinary failures are left to the command; only setup problems stop it here.
        const found = setupProblemFrom(error);
        setProblem(found);
        if (!found) setReady(true);
      }
    }, []);

    useEffect(() => {
      if (!problem && !ready) void check();
    }, []);

    if (problem) return <SetupScreen problem={problem} onRetry={() => void check()} />;
    if (!ready) return <Detail isLoading markdown="" />;
    return <Command {...props} />;
  };
}
