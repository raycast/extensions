import {
  Action,
  ActionPanel,
  Form,
  Icon,
  Toast,
  getPreferenceValues,
  open,
  showHUD,
  showToast,
} from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { useRef, useState } from "react";
import {
  RedactedAddTorrentResult,
  buildAddTorrentArgs,
  formatAddTorrentHUD,
  runPurePTCLI,
} from "./purept-cli.js";
import { buildAddTorrentURL, isDeepLinkableTarget } from "./purept-url.js";
import { redactSensitiveText } from "./redactor.js";

export default function AddTorrentCommand() {
  const prefs = getPreferenceValues<Preferences>();
  const [source, setSource] = useState("");
  const [downloadDir, setDownloadDir] = useState("");
  const [labels, setLabels] = useState("");
  const [paused, setPaused] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const isSubmittingRef = useRef(false);

  async function handleSubmit() {
    if (isSubmittingRef.current) {
      return;
    }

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

    isSubmittingRef.current = true;
    setIsSubmitting(true);
    try {
      await showToast({
        style: Toast.Style.Animated,
        title: "Adding torrent...",
      });
      const result = await runPurePTCLI<RedactedAddTorrentResult>("add", args, {
        cliPath: prefs.cliPath,
        server: prefs.defaultServer,
      });
      await showHUD(formatAddTorrentHUD(result));
    } catch (err) {
      await showFailureToast(
        new Error(
          redactSensitiveText(err instanceof Error ? err.message : String(err)),
        ),
        { title: "Could not add torrent" },
      );
    } finally {
      isSubmittingRef.current = false;
      setIsSubmitting(false);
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

    let deepLink: string;
    try {
      deepLink = buildAddTorrentURL({
        url: trimmed,
        dir: downloadDir || undefined,
        labels: labels || undefined,
        paused,
      });
    } catch (err) {
      await showFailureToast(
        new Error(
          redactSensitiveText(err instanceof Error ? err.message : String(err)),
        ),
        { title: "Invalid deep-link parameters" },
      );
      return;
    }

    try {
      await open(deepLink);
    } catch (err) {
      await showFailureToast(
        new Error(
          redactSensitiveText(err instanceof Error ? err.message : String(err)),
        ),
        { title: "Could not open PurePT" },
      );
    }
  }

  const canOpenDeepLink = !source.trim() || isDeepLinkableTarget(source);

  return (
    <Form
      isLoading={isSubmitting}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Add Via PurePT CLI"
            icon={Icon.Plus}
            onSubmit={() => void handleSubmit()}
          />
          {canOpenDeepLink ? (
            <Action
              title="Open in PurePT App"
              icon={Icon.AppWindow}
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
