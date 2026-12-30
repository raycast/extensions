import { existsSync } from "fs";
import { useEffect, useState } from "react";
import {
  Action,
  ActionPanel,
  Clipboard,
  Detail,
  Icon,
  Toast,
  getPreferenceValues,
  openExtensionPreferences,
  useNavigation,
} from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { execa } from "execa";
import { format } from "date-fns";
import {
  cookiesFromBrowser,
  getCommonArgs,
  getffmpegPath,
  getffprobePath,
  getWingetPath,
  getytdlPath,
  getYtdlpEnv,
  isMac,
  isWindows,
} from "../utils.js";
import { getYtdlpAgeDays, isYtdlpStale, parseYtdlpDiagnostics } from "../lib/doctor.js";

const { homebrewPath } = getPreferenceValues<ExtensionPreferences>();

export default function Updater({ onUpgrade }: { onUpgrade?: () => void } = {}) {
  const { pop } = useNavigation();
  const [versions, setVersions] = useState<Record<string, string>>(
    isMac ? { "yt-dlp": "", ffmpeg: "" } : { "yt-dlp": "" },
  );
  const [outdated, setOutdated] = useState<Record<string, string>>(
    isMac ? { "yt-dlp": "", ffmpeg: "" } : { "yt-dlp": "" },
  );
  const [lastChecked, setLastChecked] = useState<Date | null>(null);
  const [checkError, setCheckError] = useState<string>("");
  const [upgradingMessage, setUpgradingMessage] = useState<string>("");

  const allUpToDate = Object.values(outdated).every((version) => !version);

  const {
    data: checks,
    error: setupError,
    isLoading: isCheckingSetup,
    revalidate: rerunSetupChecks,
  } = usePromise(runSetupChecks, [], {
    // Shown inline under Setup instead; a toast would cover the version check's.
    onError: () => {},
  });

  useEffect(() => {
    if (upgradingMessage) return;
    const toast = new Toast({ style: Toast.Style.Animated, title: "Checking versions..." });
    toast.show();
    setLastChecked(null); // reset so the timestamp/loading state reflect this run, not a prior one
    setCheckError("");

    Promise.all([getVersions(), getOutdated()])
      .then(([versions, outdated]) => {
        toast.hide();
        setVersions(versions);
        setOutdated(outdated);
        setLastChecked(new Date());
      })
      .catch((error) => {
        const errorMessage = error instanceof Error ? error.message : "An unknown error occurred";
        // Record the error so the Detail body shows it and stops loading —
        // otherwise the view would sit on a permanent "Checking…" spinner.
        setCheckError(errorMessage);
        toast.style = Toast.Style.Failure;
        toast.title = "Failed to check versions";
        toast.message = errorMessage;
        if (error instanceof Error) {
          toast.primaryAction = {
            title: "Copy to Clipboard",
            onAction: () => {
              Clipboard.copy(errorMessage);
            },
          };
        }
      });
  }, [upgradingMessage]);

  const checked = Boolean(lastChecked);
  const versionLines = Object.entries(versions)
    .map(([cli, version]) => {
      // A failed check shows an em dash (the error block below explains why),
      // rather than a permanent "Checking…".
      if (checkError) return `${cli}: —`;
      // Until the check resolves, show only "Checking…" with no status — the
      // previous code rendered "(up to date)" before results came back.
      if (!checked) return `${cli}: Checking…`;
      // An empty version means the check couldn't determine it (e.g. winget
      // parse miss) — don't assert "(up to date)" for an unknown version.
      if (!version) return `${cli}: Unknown`;
      const status = outdated[cli] ? `(update available: ${outdated[cli]})` : "(up to date)";
      return `${cli}: ${version} ${status}`;
    })
    .join("\n\n");

  // A timestamp makes the instantaneous check legible: the result is real, just
  // fast. Better than a fake spinner delay.
  const checkedAt = checked ? `_Checked at ${format(lastChecked as Date, "h:mm a 'on' MMM d")}_` : "";
  const errorBlock = checkError ? `> ⚠️ Couldn't check versions: ${checkError}` : "";

  const checkLines = setupError
    ? `> ⚠️ Couldn't run the setup checks: ${setupError.message}`
    : checks
      ? checks.map(({ ok, label, detail }) => `${ok ? "✅" : "⚠️"} **${label}:** ${detail}`).join("\n\n")
      : "Checking…";
  const hasCookieProblem = checks?.some(({ ok, label }) => !ok && label === "Browser cookies") ?? false;

  return (
    <Detail
      isLoading={(!checked && !checkError && !upgradingMessage) || isCheckingSetup}
      markdown={["## Versions", versionLines, checkedAt, errorBlock, upgradingMessage, "## Setup", checkLines]
        .filter((x) => Boolean(x))
        .join("\n\n")}
      actions={
        <ActionPanel>
          {allUpToDate ? undefined : (
            <Action
              icon={Icon.Download}
              title="Upgrade"
              onAction={async () => {
                const toast = new Toast({ style: Toast.Style.Animated, title: "Upgrading..." });
                toast.show();
                try {
                  setUpgradingMessage("Upgrading... Please do not close Raycast while the upgrade is in progress.");
                  await upgrade();
                  toast.hide();
                  onUpgrade?.();
                } catch (error) {
                  toast.style = Toast.Style.Failure;
                  toast.title = "Failed to upgrade";
                  toast.message = error instanceof Error ? error.message : "An unknown error occurred";
                  if (error instanceof Error) {
                    toast.primaryAction = {
                      title: "Copy to Clipboard",
                      onAction: () => {
                        Clipboard.copy(error.message);
                      },
                    };
                  }
                } finally {
                  setUpgradingMessage("");
                  // Describe the yt-dlp that is installed now.
                  rerunSetupChecks();
                }
              }}
            />
          )}
          {hasCookieProblem && (
            <Action icon={Icon.Gear} title="Open Extension Preferences" onAction={openExtensionPreferences} />
          )}
          <Action icon={Icon.ArrowLeft} title="Back" onAction={pop} />
        </ActionPanel>
      }
    />
  );
}

type SetupCheck = { ok: boolean; label: string; detail: string };

const BROWSER_NAMES: Record<string, string> = {
  safari: "Safari",
  chrome: "Chrome",
  brave: "Brave",
  edge: "Microsoft Edge",
  firefox: "Firefox",
  opera: "Opera",
  vivaldi: "Vivaldi",
};

// Everything yt-dlp needs to download from YouTube, as yt-dlp itself sees it.
// `yt-dlp -v` with no URL prints its version, the JavaScript runtimes it found,
// its optional libraries, and (with --cookies-from-browser) whether the cookies
// could be read, then exits complaining about the missing URL.
async function runSetupChecks(): Promise<SetupCheck[]> {
  const ytdlPath = getytdlPath();
  const checks: SetupCheck[] = [];

  if (!ytdlPath || !existsSync(ytdlPath)) {
    return [{ ok: false, label: "yt-dlp", detail: "Not found. Set its path in the extension's preferences." }];
  }

  const browser = cookiesFromBrowser && cookiesFromBrowser !== "none" ? cookiesFromBrowser : undefined;
  // The same shared options downloads get, so the config preference and cookies apply here too.
  const args = ["-v", ...getCommonArgs()];
  // Same PATH the downloads run with, so a JavaScript runtime found here is one
  // a download will find.
  const { all = "" } = await execa(ytdlPath, args, { env: getYtdlpEnv(ytdlPath), all: true, reject: false });
  const diagnostics = parseYtdlpDiagnostics(all, browser);

  if (!diagnostics.version) {
    checks.push({
      ok: false,
      label: "yt-dlp",
      detail: diagnostics.fatalError
        ? `\`${ytdlPath}\` stopped with an error, so the checks below may be incomplete: ${diagnostics.fatalError}`
        : `\`${ytdlPath}\` didn't report a version.`,
    });
  } else {
    const age = getYtdlpAgeDays(diagnostics.version);
    const stale = isYtdlpStale(age);
    const ageText = age === undefined ? "" : age === 1 ? ", released 1 day ago" : `, released ${age} days ago`;
    checks.push({
      ok: !stale,
      label: "yt-dlp",
      detail: `${diagnostics.version}${ageText}${stale ? ". Update it: sites like YouTube often break older versions." : ""}`,
    });
  }

  const { usable, unusable, disabled } = diagnostics.jsRuntimes;
  const installDeno = isWindows ? "`winget install DenoLand.Deno`" : "`brew install deno`";
  checks.push(
    usable.length > 0
      ? { ok: true, label: "JavaScript runtime", detail: usable.join(", ") }
      : disabled
        ? {
            ok: false,
            label: "JavaScript runtime",
            detail: "Turned off in your yt-dlp configuration. YouTube downloads need it: remove `--no-js-runtimes`.",
          }
        : unusable.length > 0
          ? {
              ok: false,
              label: "JavaScript runtime",
              detail: `${unusable.join(", ")}: too old or not recognized by yt-dlp. Update it, or install Deno with ${installDeno}; if your yt-dlp configuration sets \`--js-runtimes\`, include deno there.`,
            }
          : {
              ok: false,
              label: "JavaScript runtime",
              detail: `None found. YouTube downloads need a supported JavaScript runtime: install Deno with ${installDeno}; if your yt-dlp configuration sets \`--js-runtimes\`, include deno there.`,
            },
  );

  checks.push(
    diagnostics.ejsVersion
      ? { ok: true, label: "YouTube challenge solver", detail: `yt-dlp-ejs ${diagnostics.ejsVersion}` }
      : {
          ok: false,
          label: "YouTube challenge solver",
          detail: "yt-dlp-ejs isn't installed, so YouTube may offer no formats. Update or reinstall yt-dlp.",
        },
  );

  for (const [label, path] of [
    ["ffmpeg", getffmpegPath()],
    ["ffprobe", getffprobePath()],
  ]) {
    checks.push(
      path && existsSync(path)
        ? { ok: true, label, detail: `\`${path}\`` }
        : { ok: false, label, detail: "Not found. Set its path in the extension's preferences." },
    );
  }

  if (!browser) {
    checks.push({ ok: true, label: "Browser cookies", detail: "Off" });
  } else {
    const name = BROWSER_NAMES[browser] ?? browser;
    const cookies = diagnostics.cookies;
    if (!cookies) {
      checks.push({
        ok: false,
        label: "Browser cookies",
        detail: `${name}: not checked, because yt-dlp stopped first`,
      });
    } else if ("count" in cookies) {
      checks.push({
        ok: true,
        label: "Browser cookies",
        detail: `Read ${cookies.count} ${cookies.count === 1 ? "cookie" : "cookies"} from ${name}`,
      });
    } else {
      const reason = cookies.error.replace(/\.$/, "");
      // Safari's cookie store is behind macOS privacy protection.
      const hint = /operation not permitted|permission/i.test(reason)
        ? "Give Raycast Full Disk Access in System Settings › Privacy & Security."
        : "Pick another browser in the extension's preferences, or set it to None.";
      checks.push({ ok: false, label: "Browser cookies", detail: `Couldn't read ${name} cookies: ${reason}. ${hint}` });
    }
  }

  return checks;
}

async function getVersions() {
  if (isMac) {
    const { stdout: infoOutput } = await execa(homebrewPath, ["info", "--json=v2", "yt-dlp", "ffmpeg"]);
    const info = JSON.parse(infoOutput) as {
      formulae: { name: string; versions: { stable: string }; installed: { version: string }[] }[];
    };
    // Show the installed version. `versions.stable` is the latest one in Homebrew,
    // which is the same as the "update available" version when an update exists.
    const versions = Object.fromEntries(
      info.formulae.map(({ name, versions, installed }) => [name, installed.at(-1)?.version ?? versions.stable]),
    );
    return versions;
  } else if (isWindows) {
    const wingetPath = await getWingetPath();

    let ytdlpVersion = "";

    try {
      const { stdout: ytdlpOutput } = await execa(wingetPath, ["list", "--id", "yt-dlp.yt-dlp", "--exact"]);
      ytdlpVersion = parseWingetVersion(ytdlpOutput);
    } catch {
      // Ignore errors
    }

    return {
      "yt-dlp": ytdlpVersion,
    };
  }
  return { "yt-dlp": "" };
}

function parseWingetVersion(output: string): string {
  const lines = output.split("\n");
  for (const line of lines) {
    if (line.includes("yt-dlp")) {
      const versionMatch = line.match(/(\d+\.)+\d+/);
      if (versionMatch) {
        return versionMatch[0];
      }
    }
  }
  return "";
}

async function getOutdated() {
  if (isMac) {
    // `brew outdated` exits with code 1 whenever something is outdated, so don't
    // treat a non-zero exit as a failure if it still printed the JSON report.
    const {
      stdout: outdatedOutput,
      stderr,
      exitCode,
    } = await execa(homebrewPath, ["outdated", "--json=v2", "yt-dlp", "ffmpeg"], { reject: false });
    if (exitCode !== 0 && !outdatedOutput.trim().startsWith("{")) {
      throw new Error(stderr.trim() || `brew outdated exited with code ${exitCode}`);
    }
    const outdated = JSON.parse(outdatedOutput) as { formulae: { name: string; current_version: string }[] };
    const versions = Object.fromEntries(outdated.formulae.map(({ name, current_version }) => [name, current_version]));
    return versions;
  } else if (isWindows) {
    const wingetPath = await getWingetPath();

    try {
      const { stdout: upgradeOutput } = await execa(wingetPath, ["upgrade"]);
      const lines = upgradeOutput.split("\n");

      const outdatedVersions: Record<string, string> = {};

      for (const line of lines) {
        if (line.includes("yt-dlp.yt-dlp")) {
          const versionMatch = line.match(/(\d+\.)+\d+/g);
          if (versionMatch && versionMatch.length >= 2) {
            outdatedVersions["yt-dlp"] = versionMatch[1];
          }
        }
      }

      return outdatedVersions;
    } catch {
      return {};
    }
  }
  return {};
}

async function upgrade() {
  if (isMac) {
    return execa(homebrewPath, ["upgrade", "yt-dlp", "ffmpeg"]);
  } else if (isWindows) {
    const wingetPath = await getWingetPath();
    await execa(wingetPath, [
      "upgrade",
      "--id",
      "yt-dlp.yt-dlp",
      "--accept-source-agreements",
      "--accept-package-agreements",
    ]);
  }
}

export async function checkUpToDate() {
  const versions = await getOutdated();
  const allUpToDate = Object.values(versions).every((version) => !version);
  return allUpToDate;
}
