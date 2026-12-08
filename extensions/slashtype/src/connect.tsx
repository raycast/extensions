import { Action, ActionPanel, Detail, Icon, open, openExtensionPreferences } from "@raycast/api";
import { useEffect, useState } from "react";
import { checkPairing, MAC_DOWNLOAD, startPairing, typedKey, type Pairing } from "./api";

type Step =
  | { name: "start" }
  | { name: "starting" }
  | { name: "waiting"; pairing: Pairing }
  | { name: "ended" }
  | { name: "failed"; message: string };

const ABOUT =
  "Slashtype keeps your snippets in one library in the cloud and types them on every Mac you use. Connect this extension to your library to search, paste and add snippets from Raycast.";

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
        "Your browser opened slashtype.co. Make a free library there or sign in, check that the page shows this code, and choose **Connect Raycast**:",
        "",
        `## ${step.pairing.code}`,
        "",
        "This view goes on by itself once you have connected. The code works for 20 minutes.",
      ].join("\n");
    case "ended":
      return ["# The code ran out", "", "Raycast was not connected in time. Press **Return** for a fresh code."].join(
        "\n",
      );
    case "failed":
      return ["# Not connected yet", "", step.message, "", "Press **Return** to try again."].join("\n");
  }
}

/** Shown by every command while this Raycast has no key: connects it in the browser, then hands back to the command. */
export function Connect(props: { onConnected: () => void }) {
  const [step, setStep] = useState<Step>({ name: "start" });

  async function begin() {
    setStep({ name: "starting" });
    try {
      const pairing = await startPairing();
      setStep({ name: "waiting", pairing });
      await open(pairing.url);
    } catch (error) {
      setStep({ name: "failed", message: error instanceof Error ? error.message : String(error) });
    }
  }

  useEffect(() => {
    if (step.name !== "waiting") return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const check = async () => {
      let state: "waiting" | "ready" | "ended" = "waiting";
      try {
        state = await checkPairing(step.pairing.secret);
      } catch {
        // Offline for a moment: the next check tries again.
      }
      if (stopped) return;
      if (state === "ready") props.onConnected();
      else if (state === "ended") setStep({ name: "ended" });
      else timer = setTimeout(check, 3000);
    };
    timer = setTimeout(check, 3000);
    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
    };
  }, [step]);

  const waiting = step.name === "waiting";
  return (
    <Detail
      isLoading={step.name === "starting"}
      markdown={markdown(step)}
      actions={
        <ActionPanel>
          {waiting ? (
            <Action title="Open the Page Again" icon={Icon.Globe} onAction={() => open(step.pairing.url)} />
          ) : (
            <Action title="Connect in Browser" icon={Icon.Link} onAction={begin} />
          )}
          {waiting && <Action title="Get a Fresh Code" icon={Icon.ArrowClockwise} onAction={begin} />}
          <Action.OpenInBrowser title="Download Slashtype for Mac" icon={Icon.Download} url={MAC_DOWNLOAD} />
          <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
        </ActionPanel>
      }
    />
  );
}
