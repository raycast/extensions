import { ReactNode, useState } from "react";
import {
  Action,
  ActionPanel,
  Clipboard,
  Color,
  Detail,
  Icon,
  Toast,
  open,
  openExtensionPreferences,
  showToast,
} from "@raycast/api";
import { ExecaError, execa } from "execa";
import { getHomebrewPath, getWingetPath, isMac, isWindows } from "../utils.js";
import { homebrewFormulaFor, isWingetUpdateNotApplicable, toolInfoFor, wingetIdFor } from "../lib/tools.js";
import { resetWingetPackagesCache } from "../lib/binary.js";

const lowerFirst = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);

const intro = (executable: string) => {
  const info = toolInfoFor(executable);
  return `# Install ${info.name}

The Downloader uses **${info.name}**${info.purpose ? `, which ${lowerFirst(info.purpose)}` : ""}. It isn't installed yet.`;
};

const macOSInstallGuide = (executable: string) => `${intro(executable)}

Press **↵** to install it with Homebrew. Bigger tools can take a couple of minutes, so keep Raycast open until it finishes.

---

**Prefer the terminal?**

\`\`\`bash
brew install ${homebrewFormulaFor(executable)}
\`\`\`

No Homebrew yet? Get it at [brew.sh](https://brew.sh).
`;

const windowsInstallGuide = (executable: string, wingetId: string) => `${intro(executable)}

Press **↵** to install it with winget. Bigger tools can take a couple of minutes, so keep Raycast open until it finishes.
${executable === "ffmpeg" || executable === "ffprobe" ? "\n_On Windows, `ffmpeg` and `ffprobe` come from yt-dlp's `yt-dlp.FFmpeg` package._\n" : ""}
---

**Prefer the terminal?**

\`\`\`bash
winget install --id=${wingetId} -e
\`\`\`
`;

const BUSY_NOTE = "> **Installing…** This can take a couple of minutes. Keep Raycast open until it finishes.\n\n";

function InstallerMetadata({ executable }: { executable: string }) {
  const info = toolInfoFor(executable);
  return (
    <Detail.Metadata>
      <Detail.Metadata.Label title="Tool" text={info.name} icon={Icon.Terminal} />
      {info.purpose && <Detail.Metadata.Label title="Used For" text={info.purpose} />}
      <Detail.Metadata.TagList title="Status">
        <Detail.Metadata.TagList.Item text="Not Installed" color={Color.Orange} />
      </Detail.Metadata.TagList>
      <Detail.Metadata.Separator />
      <Detail.Metadata.Label title="Installs With" text={isMac ? "Homebrew" : "winget"} />
      <Detail.Metadata.Label title="Package" text={isMac ? homebrewFormulaFor(executable) : wingetIdFor(executable)} />
      {info.homepage && (
        <Detail.Metadata.Link title="Website" text={info.homepage.replace(/^https:\/\//, "")} target={info.homepage} />
      )}
    </Detail.Metadata>
  );
}

/**
 * Set-up screen for a missing tool. `alternatives` are actions to download as
 * another type whose tools are already installed, so a missing tool never
 * traps the user (e.g. no monolith, but Video would work).
 */
export default function Installer({
  executable,
  onRefresh,
  alternatives,
}: {
  executable: string;
  onRefresh: () => void;
  alternatives?: ReactNode;
}) {
  const [busy, setBusy] = useState(false);
  const note = busy ? BUSY_NOTE : "";
  return (
    <Detail
      isLoading={busy}
      actions={
        <AutoInstall executable={executable} onRefresh={onRefresh} onBusyChange={setBusy} alternatives={alternatives} />
      }
      markdown={
        note + (isMac ? macOSInstallGuide(executable) : windowsInstallGuide(executable, wingetIdFor(executable)))
      }
      metadata={<InstallerMetadata executable={executable} />}
    />
  );
}

function AutoInstall({
  executable,
  onRefresh,
  onBusyChange,
  alternatives,
}: {
  executable: string;
  onRefresh: () => void;
  onBusyChange: (busy: boolean) => void;
  alternatives?: ReactNode;
}) {
  const [isLoading, setIsLoadingState] = useState(false);
  const setIsLoading = (value: boolean) => {
    setIsLoadingState(value);
    onBusyChange(value);
  };

  return (
    <ActionPanel>
      {!isLoading && isMac && (
        <Action
          title="Install with Homebrew"
          icon={Icon.Download}
          onAction={async () => {
            if (isLoading) return;

            setIsLoading(true);
            const installationToast = new Toast({ style: Toast.Style.Animated, title: "Installing..." });
            await installationToast.show();

            try {
              await execa(getHomebrewPath(), ["install", homebrewFormulaFor(executable)]);
              await installationToast.hide();
              onRefresh();
            } catch (error) {
              await installationToast.hide();
              console.error(error);
              const isCommonError = error instanceof Error;
              const isExecaError = error instanceof ExecaError;
              const isENOENT = isExecaError && error.code === "ENOENT";

              await showToast({
                style: Toast.Style.Failure,
                title: isCommonError ? (isENOENT ? "Cannot find Homebrew" : error.name) : "Installation Failed",
                message: isCommonError
                  ? isENOENT
                    ? "Please make sure your `brew` PATH is configured correctly in extension preferences. If you don't have Homebrew installed, you can download it from https://brew.sh."
                    : error.message
                  : "An unknown error occurred while trying to install",
                primaryAction: {
                  title: isENOENT ? "Open Extension Preferences" : "Copy to Clipboard",
                  onAction: () => {
                    if (isENOENT) {
                      openExtensionPreferences();
                    } else {
                      Clipboard.copy(
                        isCommonError ? error.message : "An unknown error occurred while trying to install",
                      );
                    }
                  },
                },
                secondaryAction: isENOENT
                  ? {
                      title: "Open Installation Guide in Browser",
                      onAction: () => {
                        open("https://brew.sh");
                      },
                    }
                  : undefined,
              });
            }
            setIsLoading(false);
          }}
        />
      )}
      {!isLoading && isWindows && (
        <Action
          title="Install with Winget"
          icon={Icon.Download}
          onAction={async () => {
            if (isLoading) return;

            setIsLoading(true);
            const installationToast = new Toast({ style: Toast.Style.Animated, title: "Installing..." });
            await installationToast.show();

            try {
              // Inside the try: getWingetPath throws when winget is missing,
              // and that must land in the error toast below — outside the try
              // it became an unhandled rejection and the user saw nothing.
              const wingetPath = await getWingetPath();
              await execa(wingetPath, [
                "install",
                "--accept-source-agreements",
                "--accept-package-agreements",
                `--id=${wingetIdFor(executable)}`,
                "-e",
              ]);
              await installationToast.hide();
              // Bust the winget Packages listing cache so the next
              // resolveBinary sees the just-installed package — without
              // this, a stale listing from before the install would still
              // report the binary as missing until extension reload.
              resetWingetPackagesCache();
              onRefresh();
            } catch (error) {
              await installationToast.hide();
              console.error(error);
              const isCommonError = error instanceof Error;
              const isExecaError = error instanceof ExecaError;
              const isENOENT = isExecaError && error.code === "ENOENT";

              if (isExecaError && isWingetUpdateNotApplicable(error.exitCode)) {
                await showToast({
                  style: Toast.Style.Success,
                  title: `${executable} is already installed`,
                  message: "If Raycast still can't find it, set the path in extension preferences.",
                  primaryAction: {
                    title: "Open Extension Preferences",
                    onAction: () => openExtensionPreferences(),
                  },
                });
                // "Already installed" can mean the package was installed
                // between the cache being built and this click; same
                // invalidation logic as the success branch above. Then
                // treat as a completed install and close the Installer
                // view so the user isn't stuck on it.
                resetWingetPackagesCache();
                onRefresh();
              } else {
                await showToast({
                  style: Toast.Style.Failure,
                  title: isCommonError ? (isENOENT ? "Cannot find Winget" : error.name) : "Installation Failed",
                  message: isCommonError
                    ? isENOENT
                      ? "Please make sure your `winget` PATH is configured correctly in extension preferences. If you don't have Winget installed, you can download it from https://winget.run."
                      : error.message
                    : "An unknown error occurred while trying to install",
                  primaryAction: {
                    title: isENOENT ? "Open Extension Preferences" : "Copy to Clipboard",
                    onAction: () => {
                      if (isENOENT) {
                        openExtensionPreferences();
                      } else {
                        Clipboard.copy(
                          isCommonError ? error.message : "An unknown error occurred while trying to install",
                        );
                      }
                    },
                  },
                  secondaryAction: isENOENT
                    ? {
                        title: "Open Installation Guide in Browser",
                        onAction: () => {
                          open("https://winget.run");
                        },
                      }
                    : undefined,
                });
              }
            }
            setIsLoading(false);
          }}
        />
      )}
      {alternatives && <ActionPanel.Section title="Instead">{alternatives}</ActionPanel.Section>}
    </ActionPanel>
  );
}
