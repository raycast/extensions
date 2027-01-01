import {
  Action,
  ActionPanel,
  Alert,
  Detail,
  Icon,
  LaunchType,
  confirmAlert,
  environment,
  launchCommand,
  open,
  showToast,
  Toast,
} from "@raycast/api";
import { existsSync } from "node:fs";
import { useEffect, useRef, useState } from "react";
import {
  DMGProgress,
  INSTALL_WORDS,
  InstallPageState,
  MINT_APP_PATH,
  MINT_BREW_INSTALL,
  downloadedBytes,
  downloadedMintDMG,
  findBrew,
  installFromDMG,
  installPrimary,
  installMintWithBrew,
  installSteps,
  progressFigure,
  runInstall,
} from "./install-mint";
import { MINT_DOWNLOAD_URL, MINT_WEBSITE_URL, MintCLIResolution, mintCLIPresent } from "./mint-cli";
import { UpdateMint } from "./update-view";

export { MINT_BREW_INSTALL };

const IMAGE = "![Mint sorts what fills your Mac into four groups](mint-map.jpg?raycast-width=600)";
/** How often the page looks for a mint-cli on its own: a few file lookups, no codesign. */
const RECHECK_MS = 2_000;

/**
 * The page a Raycast user sees before Mint is installed: for most people who
 * find the extension in the Store, the first thing Mint ever shows them.
 */
export function MissingMint({ resolution, onRetry }: { resolution: MintCLIResolution; onRetry: () => void }) {
  if (resolution.status === "not-found") return <InstallMint onRetry={onRetry} />;
  // Mint from the App Store or Setapp refused a request (`mint-blocker.ts`): Mint Direct, the person's choice.
  if (resolution.status === "other-edition") return <InstallMint onRetry={onRetry} edition />;
  return <MintNotReady resolution={resolution} onRetry={onRetry} />;
}

/**
 * No Mint yet (Yukun, 2026-11-13: "用户直接有了这个 raycast 插件就不用去其他页面 … 该下载的就下载, 该开启就开启"):
 * one ↵ installs Mint in Raycast (Homebrew when it is here, else the DMG through the Raycast link); one progress row
 * the whole way. Then the command the person opened comes back, with Mint (`runInstall`); Raycast does not open
 * Mint's window, which would take focus and close Raycast's (VM walk 3 12-03 W3-O2). When only the person can finish
 * (the copy into Applications), the installer opens for them with one line why. The page also checks again on its own
 * and gives way to the command once a mint-cli resolves (`install-mint.ts`).
 */
function InstallMint({
  onRetry,
  reinstall = false,
  edition = false,
}: {
  onRetry: () => void;
  reinstall?: boolean;
  /** Mint from the App Store or Setapp is here and refused a request: the page offers Mint Direct. */
  edition?: boolean;
}) {
  const [brew] = useState(() => findBrew());
  const [otherEdition] = useState(() => existsSync(MINT_APP_PATH));
  const [progress, setProgress] = useState<InstallPageState["progress"]>();
  // A Mint installer the browser already saved (VM walk 8 12-19 I2: back after Raycast had closed the page, a new
  // opening offered Install Mint again with Mint.dmg in Downloads): ↵ opens it.
  const [left, setLeft] = useState<{ dmg: string; why?: InstallPageState["why"] } | undefined>(() => {
    const saved = reinstall || edition ? undefined : downloadedMintDMG();
    return saved ? { dmg: saved } : undefined;
  });
  const [browser, setBrowser] = useState(false);
  const [brewStopped, setBrewStopped] = useState(false);
  // Mint arrived after the person left Raycast to finish (the browser, the installer): the page turns into the command
  // in place and says so once (VM walk 8 12-19 I2: nothing came back once Mint was in Applications). Not
  // launchCommand: with Raycast's window hidden it brought nothing forward and the command was gone (walk 8b R-I2 b).
  // The toast shows in the window when it is open, as a HUD when it is not.
  const told = useRef(false);
  const brewStarted = useRef(0);
  // Set before the first await, so a second ↵ in the same moment starts nothing (review 12-03 C-F11).
  const running = useRef(false);
  const [brewDownloading, setBrewDownloading] = useState(false);

  // Not while it installs: Homebrew links mint-cli before it has finished, and the check follows the install. Not
  // for a reinstall: the copy there is found, and checking it again every 2 s would only codesign it again.
  useEffect(() => {
    if (progress || reinstall) return;
    const timer = setInterval(() => {
      if (mintCLIPresent()) {
        if ((browser || left) && !told.current) {
          told.current = true;
          void showToast({ style: Toast.Style.Success, title: INSTALL_WORDS.installed });
        }
        onRetry();
      } else if (browser && !left) {
        // The Store's other way: once the browser has saved the DMG, ↵ opens it.
        const saved = downloadedMintDMG();
        if (saved) setLeft({ dmg: saved });
      }
    }, RECHECK_MS);
    return () => clearInterval(timer);
  }, [progress, reinstall, browser, left, onRetry]);

  // While Homebrew downloads: what has arrived, from its partial file.
  useEffect(() => {
    if (!brewDownloading) return;
    const timer = setInterval(() => {
      const bytes = downloadedBytes(brewStarted.current);
      if (bytes) setProgress({ bytes });
    }, 1_000);
    return () => clearInterval(timer);
  }, [brewDownloading]);

  async function install() {
    if (running.current) return;
    running.current = true;
    // Whatever ends the run (a throw included), the spinner stops and ↵ works again (review 12-03 C-F21).
    try {
      // The reinstall moves the unverified copy to the Trash: one question first.
      if (
        reinstall &&
        !(await confirmAlert({
          icon: Icon.Download,
          title: REINSTALL_WORDS.confirmTitle,
          message: REINSTALL_WORDS.confirmMessage,
          primaryAction: { title: REINSTALL_WORDS.action, style: Alert.ActionStyle.Default },
        }))
      ) {
        return;
      }
      setLeft(undefined);
      setProgress("working");
      const toast = await showToast({ style: Toast.Style.Animated, title: INSTALL_WORDS.installing });
      const show = (next: DMGProgress) => {
        setProgress(next);
        toast.message = progressFigure(next);
      };

      // Homebrew first, then the DMG in Raycast; then "Mint is ready" and this command again, with Mint. Raycast opens
      // no Mint window: what came up then took focus and closed Raycast's (VM walk 3 12-03 W3-O2). Mint's own setup
      // waits for the person (Mac Status: Finish Setting Up Mint).
      const result = await runInstall({
        brew: brew && !otherEdition && !reinstall ? brew : undefined,
        withBrew: async (found) => {
          brewStarted.current = Date.now();
          // Why Homebrew did not install, when it did not, is kept in the support folder (VM walk 12-03 V-I1).
          const step = await installMintWithBrew(found, environment.supportPath, (stage) =>
            setBrewDownloading(stage === "downloading"),
          );
          setBrewDownloading(false);
          return step;
        },
        // Without Homebrew, or when it failed: the DMG, in Raycast.
        fromDMG: () =>
          installFromDMG(environment.supportPath, show, {
            internal: environment.isDevelopment,
            ...(reinstall ? { replace: "any" as const } : {}),
          }),
        ready: () => {
          toast.style = Toast.Style.Success;
          toast.title = INSTALL_WORDS.installed;
          toast.message = undefined;
        },
        reopen: () => launchCommand({ name: environment.entryPointName, type: LaunchType.UserInitiated }),
        recheck: onRetry,
      });
      if (result.outcome === "browser") {
        // The Store's other way (`INSTALL_DMG_IN_RAYCAST` off): the browser download, then the person's drag.
        setProgress(undefined);
        setBrowser(true);
        setBrewStopped(Boolean(result.brewStopped));
        if (result.brewStopped) {
          toast.style = Toast.Style.Failure;
          toast.title = INSTALL_WORDS.brewStopped;
          toast.message = undefined;
        } else await toast.hide();
        await open(MINT_DOWNLOAD_URL);
        return;
      }
      if (result.outcome === "open-dmg") {
        setProgress(undefined);
        setLeft({ dmg: result.dmg, why: result.why });
        toast.style = Toast.Style.Success;
        toast.title = INSTALL_WORDS.finish;
        toast.message = INSTALL_WORDS.why[result.why];
        await open(result.dmg);
        return;
      }
      if (result.outcome !== "installed") {
        // `failed`; `held` comes only with a beforeReplace, which this page never passes.
        setProgress(undefined);
        toast.style = Toast.Style.Failure;
        toast.title = result.outcome === "failed" ? INSTALL_WORDS.failed[result.why] : INSTALL_WORDS.install;
        toast.message = undefined;
      }
    } finally {
      running.current = false;
      setProgress(undefined);
      setBrewDownloading(false);
    }
  }

  const state: InstallPageState = { otherEdition, progress, dmg: left?.dmg, why: left?.why, browser, brewStopped };
  const primary = installPrimary(state);
  const website = <Action.OpenInBrowser title="See How Mint Works" icon={Icon.Globe} url={MINT_WEBSITE_URL} />;

  return (
    <Detail
      navigationTitle="Mint"
      isLoading={Boolean(progress)}
      markdown={
        reinstall
          ? `${IMAGE}\n\n## This copy of Mint could not be verified\n\n${progress || left ? installSteps(state) : REINSTALL_WORDS.line}`
          : edition
            ? `${IMAGE}\n\n## ${EDITION_WORDS.title}\n\n${installSteps(state)}\n\n${EDITION_WORDS.line}`
            : `${IMAGE}\n\n${INTRO}\n\n${installSteps(state)}\n\n${ALLOWANCE}\n\n${EDITIONS}`
      }
      actions={
        <ActionPanel>
          {primary === "install" ? (
            <>
              <Action
                title={reinstall ? REINSTALL_WORDS.action : "Install Mint"}
                icon={Icon.Download}
                onAction={install}
              />
              {left ? <Action title="Open Mint Installer" icon={Icon.Box} onAction={() => open(left.dmg)} /> : null}
            </>
          ) : primary === "open-dmg" && left ? (
            <>
              <Action title="Open Mint Installer" icon={Icon.Box} onAction={() => open(left.dmg)} />
              <Action title="Install Mint" icon={Icon.Download} onAction={install} />
            </>
          ) : null}
          <Action.OpenInBrowser title="Download Mint" icon={Icon.Download} url={MINT_DOWNLOAD_URL} />
          {website}
        </ActionPanel>
      }
    />
  );
}

const INTRO = `## Mint for Raycast works with the Mint app

Mint does the scanning, cleaning and organizing on your Mac. These commands are its shortcuts in Raycast.`;

const ALLOWANCE = "Free to start: scan and free memory anytime, plus 1 GB a week to optimize, clean and organize.";

const EDITIONS =
  "This extension works with Mint Direct. Mint from the Mac App Store or Setapp does not include its command-line tool, and those editions have their own features and access.";

/** The page when Mint from the App Store or Setapp refused a request (drafts for Yukun, 2026-11-23). */
export const EDITION_WORDS = {
  title: "These commands work with Mint Direct",
  line: "Mint from the Mac App Store or Setapp keeps its own features and access. Mint Direct adds these Raycast commands.",
};

/** The reinstall's words (drafts for Yukun, to her rules: value, not process; one proposal, one verb). */
const REINSTALL_WORDS = {
  line: "Reinstall Mint from DZG Studio and every command works. Press ↵.",
  action: "Reinstall Mint",
  confirmTitle: "Reinstall Mint?",
  confirmMessage:
    "The copy there now isn't signed by DZG Studio. It moves to the Trash, and Mint from DZG Studio takes its place.",
};

/** How many times a busy Mac is checked again quietly, and how far apart, before the page asks (Yukun, 11-14). */
const QUIET_RECHECKS = 2;
const QUIET_RECHECK_MS = 8_000;

/**
 * A Mint is here but cannot be used yet. Each is one proposal, one yes (Yukun, 2026-11-14): too old → Update Mint
 * (`update-view.tsx`); not signed by DZG Studio → Reinstall Mint; macOS too slow to say → checked again quietly twice,
 * then ↵ checks again.
 */
function MintNotReady({ resolution, onRetry }: { resolution: MintCLIResolution; onRetry: () => void }) {
  if (resolution.status === "incompatible") return <UpdateMint onDone={onRetry} />;
  if (resolution.status === "untrusted") return <InstallMint onRetry={onRetry} reinstall />;
  return <MintBusy onRetry={onRetry} />;
}

function MintBusy({ onRetry }: { onRetry: () => void }) {
  const [tries, setTries] = useState(0);
  const quiet = tries < QUIET_RECHECKS;
  useEffect(() => {
    if (!quiet) return;
    const timer = setTimeout(() => {
      setTries((count) => count + 1);
      onRetry();
    }, QUIET_RECHECK_MS);
    return () => clearTimeout(timer);
  }, [quiet, tries, onRetry]);
  return (
    <Detail
      navigationTitle="Mint"
      isLoading={quiet}
      markdown={`${IMAGE}\n\n## Mint didn't answer in time${quiet ? "" : "\n\nYour Mac is busy right now. Try again in a moment."}`}
      actions={
        <ActionPanel>
          <Action title="Check Again" icon={Icon.ArrowClockwise} onAction={onRetry} />
          <Action.OpenInBrowser title="See How Mint Works" icon={Icon.Globe} url={MINT_WEBSITE_URL} />
        </ActionPanel>
      }
    />
  );
}
