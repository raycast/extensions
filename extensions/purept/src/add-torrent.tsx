import {
  Action,
  ActionPanel,
  Form,
  Toast,
  getPreferenceValues,
  open,
  showHUD,
  showToast,
} from "@raycast/api";
import { useState } from "react";
import {
  PurePTPreferences,
  RedactedAddTorrentResult,
  buildAddTorrentArgs,
  formatAddTorrentHUD,
  runPurePTCLI,
} from "./purept-cli.js";
import { buildAddTorrentURL, isDeepLinkableTarget } from "./purept-url.js";
import { redactSensitiveText } from "./redactor.js";

export default function AddTorrentCommand() {
  const prefs = getPreferenceValues<PurePTPreferences>();
  const [source, setSource] = useState("");
  const [downloadDir, setDownloadDir] = useState("");
  const [labels, setLabels] = useState("");
  const [paused, setPaused] = useState(false);

  async function handleSubmit() {
    const trimmed = source.trim();
    if (!trimmed) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Torrent source is required",
      });
      return;
    }

    const args = buildAddTorrentArgs({
      source: trimmed,
      dir: downloadDir,
      labels,
      paused,
    });

    await showToast({
      style: Toast.Style.Animated,
      title: "Adding torrent...",
    });
    try {
      const result = await runPurePTCLI<RedactedAddTorrentResult>("add", args, {
        cliPath: prefs.cliPath,
        server: prefs.defaultServer,
      });
      await showHUD(formatAddTorrentHUD(result));
    } catch (err) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Could not add torrent",
        message: redactSensitiveText(
          err instanceof Error ? err.message : String(err),
        ),
      });
    }
  }

  async function openInPurePT() {
    const trimmed = source.trim();
    if (!trimmed) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Torrent source is required",
      });
      return;
    }
    if (!isDeepLinkableTarget(trimmed)) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Local .torrent files must be added via purept CLI",
        message:
          "Only magnet:?, http://, and https:// sources can open via purept://add.",
      });
      return;
    }

    try {
      const deepLink = buildAddTorrentURL({
        url: trimmed,
        dir: downloadDir || undefined,
        labels: labels || undefined,
        paused,
      });
      await open(deepLink);
    } catch (err) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Invalid deep-link parameters",
        message: redactSensitiveText(
          err instanceof Error ? err.message : String(err),
        ),
      });
    }
  }

  const canOpenDeepLink = !source.trim() || isDeepLinkableTarget(source);

  return (
    <Form
      navigationTitle="Add Torrent to PurePT"
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Add via purept CLI"
            onSubmit={() => void handleSubmit()}
          />
          {canOpenDeepLink ? (
            <Action
              title="Open in PurePT App"
              onAction={() => void openInPurePT()}
            />
          ) : null}
        </ActionPanel>
      }
    >
      <Form.TextField
        id="source"
        title="Source"
        placeholder="magnet:?xt=urn:btih:... or /path/to/file.torrent"
        value={source}
        onChange={setSource}
      />
      <Form.TextField
        id="dir"
        title="Download Directory"
        placeholder="Optional POSIX download path"
        value={downloadDir}
        onChange={setDownloadDir}
      />
      <Form.TextField
        id="labels"
        title="Labels"
        placeholder="Optional comma-separated labels"
        value={labels}
        onChange={setLabels}
      />
      <Form.Checkbox
        id="paused"
        label="Add Paused"
        value={paused}
        onChange={setPaused}
      />
    </Form>
  );
}
