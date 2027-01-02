import {
  Action,
  ActionPanel,
  Detail,
  Form,
  getPreferenceValues,
  Icon,
  Keyboard,
  open,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { useRef, useState } from "react";
import {
  analyzeScript,
  APP_STORE_URL,
  createIphoneScriptLink,
  durationWords,
  escapeMarkdown,
  formatClock,
  isScriptTruncated,
  LONG_SENTENCE_WORDS,
  MAX_FRAGMENT_CHARS,
  obsDockUrl,
  PACE_PRESETS,
  qrSvgDataUri,
  readInitialScript,
  speakingSeconds,
  TARGET_PRESETS,
  webTeleprompterUrl,
  wordsForSeconds,
} from "./lib/script";

function EditScriptForm({ initial, onSave }: { initial: string; onSave: (text: string) => void }) {
  const { pop } = useNavigation();
  const [draft, setDraft] = useState(initial);

  return (
    <Form
      navigationTitle="Edit Script to Time"
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Calculate Speaking Time"
            icon={Icon.Clock}
            onSubmit={() => {
              onSave(draft);
              pop();
            }}
          />
        </ActionPanel>
      }
    >
      <Form.TextArea
        id="script"
        title="Script"
        placeholder="Paste or type your script..."
        value={draft}
        onChange={setDraft}
      />
    </Form>
  );
}

export default function SpeakingTimeCommand() {
  const prefs = getPreferenceValues<ExtensionPreferences>();
  const defaultWpm = Number(prefs.defaultWpm) || 150;
  const { push } = useNavigation();
  const [script, setScript] = useState("");
  const [sourceLabel, setSourceLabel] = useState("Empty");
  const sendingQrRef = useRef(false);
  const userEditedRef = useRef(false);

  const { isLoading } = usePromise(readInitialScript, [], {
    onData: (found) => {
      if (found.text && !userEditedRef.current) {
        setScript(found.text);
        setSourceLabel(found.from === "selection" ? "Selected text" : "Clipboard");
      }
    },
  });

  const stats = analyzeScript(script);
  const mainSeconds = speakingSeconds(script, defaultWpm);

  async function sendToIphone() {
    if (sendingQrRef.current) return;
    if (!script.trim()) {
      await showToast({ style: Toast.Style.Failure, title: "Add a script first" });
      return;
    }
    sendingQrRef.current = true;
    const toast = await showToast({ style: Toast.Style.Animated, title: "Creating iPhone QR code..." });
    try {
      const result = await createIphoneScriptLink(script);
      toast.style = Toast.Style.Success;
      toast.title = "QR code ready";
      const qrBlock = result.qr ? `![Scan with iPhone](${qrSvgDataUri(result.qr)})\n\n` : "";
      push(
        <Detail
          navigationTitle="Scan on iPhone"
          markdown={`# Scan to Film on iPhone\n\n${qrBlock}Open with your iPhone or iPad camera to load this script into **YapCam**.`}
          actions={
            <ActionPanel>
              <Action.OpenInBrowser title="Open Handoff Page" url={result.url} icon={Icon.Globe} />
              <Action.CopyToClipboard title="Copy iPhone Link" content={result.url} icon={Icon.Clipboard} />
              <Action.OpenInBrowser title="Get YapCam on App Store" url={APP_STORE_URL} icon={Icon.Mobile} />
            </ActionPanel>
          }
        />,
      );
    } catch (error) {
      await showFailureToast(error, { title: "Could not create iPhone link" });
    } finally {
      sendingQrRef.current = false;
    }
  }

  const paceRows = PACE_PRESETS.map((p) => {
    const secs = speakingSeconds(script, p.wpm);
    return `| ${p.label} (${p.wpm} WPM) | **${formatClock(secs)}** | ${p.note} |`;
  }).join("\n");

  const targetRows = TARGET_PRESETS.map(
    (t) => `| ${t.label} | **${wordsForSeconds(t.seconds, defaultWpm)} words** | ${t.note} |`,
  ).join("\n");

  const longSection =
    stats.longSentences.length > 0
      ? [
          `### Breath Check (${stats.longSentences.length} sentence${stats.longSentences.length === 1 ? "" : "s"} over ${LONG_SENTENCE_WORDS} words)`,
          ...stats.longSentences
            .slice(0, 3)
            .map(
              (s) =>
                `- **${s.words} words:** "${escapeMarkdown(s.text.slice(0, 120))}${s.text.length > 120 ? "..." : ""}"`,
            ),
        ].join("\n")
      : stats.words > 0
        ? `### Breath Check\nAll sentences are under ${LONG_SENTENCE_WORDS} words for comfortable camera delivery.`
        : "";

  const markdown =
    stats.words > 0
      ? [
          `# ${formatClock(mainSeconds)} at ${defaultWpm} WPM`,
          `${durationWords(mainSeconds)} · **${stats.words.toLocaleString("en-US")} words** · ${stats.sentences} sentences · ${stats.paragraphs} paragraphs`,
          "",
          "### Duration by Speaking Pace",
          "| Pace | Time | Best for |",
          "| :--- | :--- | :--- |",
          paceRows,
          "",
          longSection,
          "",
          `### Reference Word Counts (${defaultWpm} WPM)`,
          "| Video length | Target words | Typical format |",
          "| :--- | :--- | :--- |",
          targetRows,
        ].join("\n")
      : [
          "# Calculate Speaking Time",
          "Select text or copy a script before opening this command, or press **Enter** to paste a script.",
          "",
          `### Reference Word Counts (${defaultWpm} WPM)`,
          "| Video length | Target words | Typical format |",
          "| :--- | :--- | :--- |",
          targetRows,
        ].join("\n");

  const summary =
    stats.words > 0
      ? `${stats.words} words · ${formatClock(mainSeconds)} (${durationWords(mainSeconds)}) at ${defaultWpm} WPM`
      : "No script loaded";

  return (
    <Detail
      isLoading={isLoading}
      markdown={markdown}
      metadata={
        <Detail.Metadata>
          <Detail.Metadata.Label title="Source" text={sourceLabel} />
          <Detail.Metadata.Label title="Words" text={stats.words.toLocaleString("en-US")} />
          <Detail.Metadata.Label title="Time" text={`${formatClock(mainSeconds)} (${defaultWpm} WPM)`} />
          <Detail.Metadata.Label title="Avg Words / Sentence" text={String(stats.avgWordsPerSentence)} />
          <Detail.Metadata.Label
            title="Long Sentences"
            text={stats.longSentences.length > 0 ? `${stats.longSentences.length} (> ${LONG_SENTENCE_WORDS}w)` : "None"}
          />
          <Detail.Metadata.Separator />
          <Detail.Metadata.Link
            title="Full Web Timer"
            target="https://yapcam.cc/script-timer?utm_source=raycast"
            text="yapcam.cc/script-timer"
          />
        </Detail.Metadata>
      }
      actions={
        <ActionPanel>
          {stats.words > 0 ? (
            <>
              <Action
                title="Open in Web Teleprompter"
                icon={Icon.Video}
                onAction={async () => {
                  const truncated = isScriptTruncated(script);
                  await open(webTeleprompterUrl(script));
                  if (truncated) {
                    await showToast({
                      style: Toast.Style.Failure,
                      title: "Script truncated in link",
                      message: `URL links support up to ${MAX_FRAGMENT_CHARS.toLocaleString("en-US")} characters.`,
                    });
                  }
                }}
              />
              <Action
                title="Send to iPhone Camera (QR)"
                icon={Icon.Mobile}
                shortcut={{
                  macOS: { modifiers: ["cmd", "shift"], key: "i" },
                  Windows: { modifiers: ["ctrl", "shift"], key: "i" },
                }}
                onAction={sendToIphone}
              />
              <Action
                title="Edit Script"
                icon={Icon.Pencil}
                shortcut={Keyboard.Shortcut.Common.Edit}
                onAction={() =>
                  push(
                    <EditScriptForm
                      initial={script}
                      onSave={(next) => {
                        userEditedRef.current = true;
                        setScript(next);
                        setSourceLabel("Edited");
                      }}
                    />,
                  )
                }
              />
              <Action
                title="Open in OBS Dock"
                icon={Icon.Monitor}
                onAction={async () => {
                  const truncated = isScriptTruncated(script);
                  await open(obsDockUrl(script));
                  if (truncated) {
                    await showToast({
                      style: Toast.Style.Failure,
                      title: "Script truncated in link",
                      message: `URL links support up to ${MAX_FRAGMENT_CHARS.toLocaleString("en-US")} characters.`,
                    });
                  }
                }}
              />
              <Action.CopyToClipboard title="Copy Timing Summary" content={summary} icon={Icon.Clipboard} />
            </>
          ) : (
            <Action
              title="Paste or Type Script"
              icon={Icon.Pencil}
              onAction={() =>
                push(
                  <EditScriptForm
                    initial={script}
                    onSave={(next) => {
                      setScript(next);
                      setSourceLabel("Pasted");
                    }}
                  />,
                )
              }
            />
          )}
        </ActionPanel>
      }
    />
  );
}
