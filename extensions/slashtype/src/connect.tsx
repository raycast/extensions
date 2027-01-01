import {
  Action,
  ActionPanel,
  Detail,
  Icon,
  launchCommand,
  LaunchType,
  open,
  openExtensionPreferences,
  showToast,
  Toast,
} from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useEffect, useRef, useState } from "react";
import {
  CHECK_EXPORT_PAGE,
  checkPairing,
  clearPendingPairing,
  DESKTOP_DOWNLOAD,
  DESKTOP_DOWNLOAD_TITLE,
  IS_WINDOWS,
  loadPendingPairing,
  MERGE_EXPORTS_PAGE,
  saveKey,
  savePendingPairing,
  startPairing,
  typedKey,
  type Pairing,
} from "./api";

type Step =
  | { name: "start" }
  | { name: "starting" }
  | { name: "waiting"; pairing: Pairing }
  | { name: "ended" }
  | { name: "failed"; message: string };

const ABOUT =
  "Slashtype keeps your snippets in one library in the cloud and types them on every Mac and Windows PC you use. Connect this extension to your library to search, paste and add snippets from Raycast.";

function markdown(step: Step): string {
  switch (step.name) {
    case "start":
    case "starting":
      return [
        "# Connect Raycast to Slashtype",
        "",
        ABOUT,
        "",
        typedKey()
          ? "The key in this extension's preferences does not open a library (it was mistyped or turned off). Remove it in the preferences, then connect here."
          : "Press **Return** to open slashtype.co, where you make a free library (or sign in) and connect Raycast. There is no key to copy.",
      ].join("\n");
    case "waiting":
      return [
        "# Connect in your browser",
        "",
        "Your browser opened slashtype.co. Make a free library there or sign in, type this code on the page, and choose **Connect Raycast**:",
        "",
        `## ${step.pairing.code}`,
        "",
        "This view goes on by itself once you have connected. Type the code within 20 minutes. If you close Raycast after connecting, open this command again within a day and it finishes by itself.",
      ].join("\n");
    case "ended":
      return ["# The code ran out", "", "Raycast was not connected in time. Press **Return** for a fresh code."].join(
        "\n",
      );
    case "failed":
      return ["# Not connected yet", "", step.message, "", "Press **Return** to try again."].join("\n");
  }
}

async function exportSnippets() {
  try {
    await launchCommand({
      name: "export-snippets",
      extensionName: "snippets",
      ownerOrAuthorName: "raycast",
      type: LaunchType.UserInitiated,
    });
  } catch {
    await showToast({
      style: Toast.Style.Failure,
      title: "Couldn’t open Export Snippets",
      message: "Search for Export Snippets in Raycast. If it’s disabled, enable it in Raycast Settings.",
    });
  }
}

export function ExportActions() {
  return (
    <>
      {!IS_WINDOWS && <Action title="Export Snippets from Raycast" icon={Icon.Upload} onAction={exportSnippets} />}
      <Action.OpenInBrowser title="Check Export in Browser" icon={Icon.Globe} url={CHECK_EXPORT_PAGE} />
      <Action.OpenInBrowser title="Merge Two Exports in Browser" icon={Icon.Globe} url={MERGE_EXPORTS_PAGE} />
    </>
  );
}

/** Shown by every command while this Raycast has no key: connects it in the browser, then hands back to the command. */
export function Connect(props: { onConnected: () => void; importing?: boolean }) {
  const [step, setStep] = useState<Step>({ name: "start" });
  const activeSecretRef = useRef<string | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const waitingSecret = step.name === "waiting" ? step.pairing.secret : null;

  function clearPollTimer() {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = undefined;
    }
  }

  const { isLoading: isRestoring } = usePromise(loadPendingPairing, [], {
    onData: (pending) => {
      if (!pending) return;
      activeSecretRef.current = pending.secret;
      setStep((current) => (current.name === "start" ? { name: "waiting", pairing: pending } : current));
    },
    onError: () => {
      // Ignore storage read failures so the user can still start a fresh pairing code.
    },
  });

  useEffect(() => {
    activeSecretRef.current = waitingSecret;
    return () => {
      activeSecretRef.current = null;
      clearPollTimer();
    };
  }, [waitingSecret]);

  async function begin() {
    activeSecretRef.current = null;
    clearPollTimer();
    setStep({ name: "starting" });
    try {
      await clearPendingPairing();
      const pairing = await startPairing();
      await savePendingPairing(pairing);
      activeSecretRef.current = pairing.secret;
      setStep({ name: "waiting", pairing });
      await open(pairing.url);
    } catch (error) {
      setStep({ name: "failed", message: error instanceof Error ? error.message : String(error) });
    }
  }

  const { revalidate } = usePromise(
    async (secret: string) => {
      const result = await checkPairing(secret);
      return { secret, result };
    },
    [waitingSecret ?? ""],
    {
      execute: Boolean(waitingSecret),
      onData: async ({ secret, result }) => {
        if (activeSecretRef.current !== secret) return;
        if (result.state === "ready") {
          clearPollTimer();
          await saveKey(result.key);
          await clearPendingPairing();
          if (activeSecretRef.current !== secret) return;
          props.onConnected();
        } else if (result.state === "ended") {
          clearPollTimer();
          await clearPendingPairing();
          setStep({ name: "ended" });
        } else {
          clearPollTimer();
          timerRef.current = setTimeout(() => {
            if (activeSecretRef.current === secret) revalidate();
          }, 3000);
        }
      },
      onError: () => {
        // Offline for a moment: try again on the next interval if this pairing is still current.
        const secret = activeSecretRef.current;
        if (!secret) return;
        clearPollTimer();
        timerRef.current = setTimeout(() => {
          if (activeSecretRef.current === secret) revalidate();
        }, 3000);
      },
    },
  );

  const waiting = step.name === "waiting";
  return (
    <Detail
      isLoading={isRestoring || step.name === "starting"}
      markdown={
        props.importing && step.name === "start"
          ? markdown(step) +
            "\n\nRun **Export Snippets** in Raycast. In Actions, choose **Check Export in Browser** to preview one file or **Merge Two Exports in Browser** to compare shortcuts from two Macs. Both work locally before you connect."
          : markdown(step)
      }
      actions={
        <ActionPanel>
          {waiting ? (
            <Action title="Open the Page Again" icon={Icon.Globe} onAction={() => open(step.pairing.url)} />
          ) : (
            <Action title="Connect in Browser" icon={Icon.Link} onAction={begin} />
          )}
          {waiting && <Action title="Get a Fresh Code" icon={Icon.ArrowClockwise} onAction={begin} />}
          {props.importing && <ExportActions />}
          <Action.OpenInBrowser title={DESKTOP_DOWNLOAD_TITLE} icon={Icon.Download} url={DESKTOP_DOWNLOAD} />
          <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
        </ActionPanel>
      }
    />
  );
}
