import {
  Action,
  ActionPanel,
  Detail,
  Form,
  Icon,
  LocalStorage,
  getPreferenceValues,
  openExtensionPreferences,
  useNavigation,
} from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { hostname } from "node:os";
import { setTimeout as delay } from "node:timers/promises";
import { useRef, useState } from "react";
import { origin, pair, status, storageKey } from "./client";
import { launch } from "./status";

type Pairing = Awaited<ReturnType<typeof pair>>;

function PairingStatus({ pairing }: { pairing: Pairing }) {
  const abortable = useRef<AbortController | null>(null);
  const { isLoading, error, data } = usePromise(
    async () => {
      const signal = abortable.current?.signal;
      const deadline = Date.now() + 120000;
      while (Date.now() < deadline) {
        await delay(2000, undefined, { signal });
        const result = await status(pairing.track_id);
        signal?.throwIfAborted();
        if (result.status === "granted") {
          await LocalStorage.setItem(storageKey, pairing.app_token);
          return true;
        }
        if (result.status !== "pending") throw new Error("Authorization " + result.status);
      }
      throw new Error("Authorization expired.");
    },
    [],
    { abortable, onError: () => undefined },
  );

  if (error)
    return <Detail markdown={"# Pairing failed\n\n" + error.message + "\n\nPress Esc to return and try again."} />;
  return (
    <Detail
      isLoading={isLoading}
      markdown={
        data
          ? "# Freebox paired\n\nManage application permissions in Freebox OS to enable Wi-Fi, downloads and restart controls."
          : "# Confirm on your Freebox Server\n\nApprove Raycast Freebox on the front panel within two minutes. Keep this window open."
      }
      actions={
        data ? (
          <ActionPanel>
            <Action title="Open Dashboard" icon={Icon.Globe} onAction={() => launch("connection-details")} />
          </ActionPanel>
        ) : undefined
      }
    />
  );
}

export default function Authorize() {
  const { push } = useNavigation();
  const [pending, setPending] = useState(false);
  async function start() {
    if (pending) return;
    setPending(true);
    try {
      if (getPreferenceValues<Preferences>().appToken)
        throw new Error("Clear the existing App Token preference before pairing again.");
      const pairing = await pair(hostname());
      push(<PairingStatus pairing={pairing} />);
    } catch (error) {
      await showFailureToast(error, { title: "Pairing Failed" });
    } finally {
      setPending(false);
    }
  }
  return (
    <Form
      isLoading={pending}
      actions={
        <ActionPanel>
          <Action.SubmitForm icon={Icon.Key} title="Pair Freebox" onSubmit={start} />
          <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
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
