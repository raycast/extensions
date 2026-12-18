import {
  Action,
  ActionPanel,
  Detail,
  Form,
  LaunchType,
  LocalStorage,
  getPreferenceValues,
  launchCommand,
  openExtensionPreferences,
} from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { hostname } from "node:os";
import { useEffect, useRef, useState } from "react";
import { origin, pair, status, storageKey } from "./client";

export default function Authorize() {
  const [step, setStep] = useState<"ready" | "waiting" | "done">("ready");
  const closed = useRef(false);
  useEffect(() => {
    closed.current = false;
    return () => {
      closed.current = true;
    };
  }, []);
  async function start() {
    try {
      if (getPreferenceValues<Preferences>().appToken)
        throw new Error("Clear the existing App Token preference before pairing again.");
      setStep("waiting");
      const { app_token, track_id } = await pair(hostname());
      const deadline = Date.now() + 120000;
      while (Date.now() < deadline) {
        await new Promise((resolve) => setTimeout(resolve, 2000));
        if (closed.current) return;
        const result = await status(track_id);
        if (result.status === "granted") {
          await LocalStorage.setItem(storageKey, app_token);
          setStep("done");
          return;
        }
        if (result.status !== "pending") throw new Error("Authorization " + result.status);
      }
      throw new Error("Authorization expired. Try again near your Freebox.");
    } catch (error) {
      setStep("ready");
      await showFailureToast(error, { title: "Pairing failed" });
    }
  }
  if (step === "waiting")
    return (
      <Detail
        isLoading
        markdown="# Confirm on your Freebox Server\n\nApprove Raycast Freebox on the front panel within two minutes. Keep this window open."
      />
    );
  if (step === "done")
    return (
      <Detail
        markdown="# Freebox paired\n\nManage application permissions in Freebox OS to enable Wi-Fi, downloads and restart controls."
        actions={
          <ActionPanel>
            <Action
              title="Open Dashboard"
              onAction={() => launchCommand({ name: "connection-details", type: LaunchType.UserInitiated })}
            />
          </ActionPanel>
        }
      />
    );
  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Pair Freebox" onSubmit={start} />
          <Action title="Open Extension Preferences" onAction={openExtensionPreferences} />
        </ActionPanel>
      }
    >
      <Form.Description title="Server" text={origin} />
      <Form.Description text="Join your home network and stand near the Server. Press Enter, then approve access on its display." />
      {origin.startsWith("http:") && (
        <Form.Description
          title="Local HTTP"
          text="Pairing and session tokens travel unencrypted. Only continue on a trusted network, or configure a trusted HTTPS URL in preferences."
        />
      )}
    </Form>
  );
}
