import { ReactNode, useRef, useState } from "react";
import {
  Action,
  ActionPanel,
  Color,
  Detail,
  Icon,
  Keyboard,
  Toast,
  openExtensionPreferences,
  showToast,
  useNavigation,
} from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { ExecaError, execa } from "execa";
import { isWindows } from "../utils.js";
import { UPGRADE_TIMEOUT_MS, managerSetup, packageManagerPath } from "../lib/package-manager.js";
import { installPlan, missingTools } from "../lib/tool-setup.js";
import { isWingetUpdateNotApplicable, toolInfoFor } from "../lib/tools.js";
import { resetWingetPackagesCache } from "../lib/binary.js";

export default function Installer({
  tools,
  onRefresh,
  alternatives,
}: {
  tools: string[];
  onRefresh?: () => void;
  alternatives?: ReactNode;
}) {
  const { pop } = useNavigation();
  const manager = usePromise(packageManagerPath);
  const setup = managerSetup();
  const [openedSetup, setOpenedSetup] = useState(false);
  const [progress, setProgress] = useState("");
  const running = useRef(false);
  const [remaining, setRemaining] = useState(() => missingTools(tools));
  const packages = installPlan(remaining, isWindows);
  const first = packages[0];
  const busy = manager.isLoading || !!progress;

  async function checkAgain() {
    resetWingetPackagesCache();
    const pending = missingTools(tools);
    setRemaining(pending);
    if (onRefresh) onRefresh();
    else if (!pending.length) return pop();
    await manager.revalidate();
  }

  async function install(selected: string[]) {
    if (!manager.data || running.current) return;
    running.current = true;
    let toast: Toast | undefined;
    let current = "";
    try {
      toast = await showToast({ style: Toast.Style.Animated, title: "Installing Tools" });
      let stopAfterCurrent = false;
      if (selected.length > 1)
        toast.primaryAction = {
          title: "Stop After Current Package",
          onAction: () => {
            stopAfterCurrent = true;
            setProgress("Finishing current package…");
          },
        };
      for (const [index, pkg] of selected.entries()) {
        current = toolInfoFor(pkg).name;
        const status = `Installing ${current} (${index + 1} of ${selected.length})`;
        setProgress(status);
        toast.title = status;
        const args = isWindows
          ? [
              "install",
              "--accept-source-agreements",
              "--accept-package-agreements",
              `--id=${pkg}`,
              "-e",
              "--disable-interactivity",
            ]
          : ["install", pkg];
        try {
          await execa(manager.data, args, { windowsHide: true, timeout: UPGRADE_TIMEOUT_MS, stdin: "ignore" });
        } catch (error) {
          if (!(isWindows && error instanceof ExecaError && isWingetUpdateNotApplicable(error.exitCode))) throw error;
        }
        resetWingetPackagesCache();
        if (installPlan(missingTools(tools), isWindows).includes(pkg)) {
          throw new Error(
            `${setup.name} finished but Raycast still can't find ${current}. Set its path in extension preferences, then check again.`,
          );
        }
        if (stopAfterCurrent) break;
      }
      toast.primaryAction = undefined;
      toast.style = Toast.Style.Success;
      toast.title = selected.length === 1 || stopAfterCurrent ? `${current} Installed` : "Tools Installed";
    } catch (error) {
      await toast?.hide();
      await showFailureToast(
        isWindows
          ? new Error(
              `${error instanceof Error ? error.message : String(error)} If WinGet needs input, use the manual command below in a terminal and choose Check Again.`,
            )
          : error,
        {
          title: `Could Not Install ${current}`,
          primaryAction: { title: "Open Extension Preferences", onAction: openExtensionPreferences },
        },
      );
    } finally {
      running.current = false;
      setProgress("");
      await checkAgain();
    }
  }

  const getManager = <Action.OpenInBrowser title={setup.action} url={setup.url} onOpen={() => setOpenedSetup(true)} />;
  const list = packages
    .map((pkg) => {
      const info = toolInfoFor(pkg);
      return `- **${info.name}** — ${info.purpose}`;
    })
    .join("\n");
  const commands = packages
    .map((pkg) => (isWindows ? `winget install --id=${pkg} -e` : `brew install ${pkg}`))
    .join("\n");
  const guide = !first
    ? "# Tools Ready\n\nChoose **Continue** to return."
    : manager.isLoading
      ? `Checking for ${setup.name}…`
      : !manager.data
        ? `# Set Up ${setup.name} First

The Downloader couldn't find **${setup.name}**. To install the tools below:

1. ${setup.instructions}
2. Return here and choose **Check Again**.
3. Review the tools and press **↵** to install.

${list}

Already installed? Set the paths in **Extension Preferences** instead.${isWindows ? "" : " For a custom Homebrew installation, set **Advanced: Homebrew Path (macOS)** to the brew executable."}`
        : `# ${progress || (packages.length > 1 ? "Install Required Tools" : `Install ${toolInfoFor(first).name}`)}

${list}

${progress ? "Keep Raycast open until installation finishes." : `Press **↵** to install ${packages.length > 1 ? "all listed packages" : "this package"} with ${setup.name}. Keep Raycast open until installation finishes.`}

---

**Prefer the terminal?**

\`\`\`
${commands}
\`\`\`

After a manual installation, choose **Check Again**.`;

  return (
    <Detail
      isLoading={busy}
      markdown={guide}
      metadata={
        first ? (
          <Detail.Metadata>
            <Detail.Metadata.Label title="Installs With" text={setup.name} icon={Icon.Terminal} />
            <Detail.Metadata.TagList title="Status">
              <Detail.Metadata.TagList.Item
                text={
                  progress ||
                  (manager.isLoading ? "Checking…" : manager.data ? "Ready to Install" : `${setup.name} Not Found`)
                }
                color={progress ? Color.Blue : Color.Orange}
              />
            </Detail.Metadata.TagList>
            {packages.map((pkg) => (
              <Detail.Metadata.Link
                key={pkg}
                title={toolInfoFor(pkg).name}
                text={pkg}
                target={toolInfoFor(pkg).homepage}
              />
            ))}
          </Detail.Metadata>
        ) : undefined
      }
      actions={
        !busy ? (
          <ActionPanel>
            {first && manager.data && (
              <Action
                title={packages.length > 1 ? "Install All Required Tools" : `Install with ${setup.name}`}
                icon={Icon.Download}
                onAction={() => install(packages)}
              />
            )}
            {first && manager.data && packages.length > 1 && (
              <Action
                title={`Install ${toolInfoFor(first).name} Only`}
                icon={Icon.Download}
                onAction={() => install([first])}
              />
            )}
            {first && !manager.data && !openedSetup && getManager}
            <Action
              title={first ? "Check Again" : "Continue"}
              icon={Icon.ArrowClockwise}
              shortcut={Keyboard.Shortcut.Common.Refresh}
              onAction={checkAgain}
            />
            {first && !manager.data && openedSetup && getManager}
            <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
            <Action.OpenInBrowser title="Open Installation Help" url={setup.guide} />
            {alternatives && <ActionPanel.Section title="Instead">{alternatives}</ActionPanel.Section>}
          </ActionPanel>
        ) : undefined
      }
    />
  );
}
