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
  APP_STORE_URL,
  createIphoneScriptLink,
  durationWords,
  effectiveWordCount,
  formatClock,
  type IphoneScriptResult,
  isScriptTruncated,
  MAX_FRAGMENT_CHARS,
  obsDockUrl,
  PACE_PRESETS,
  qrSvgDataUri,
  readInitialScript,
  speakingSeconds,
  webTeleprompterUrl,
} from "./lib/script";

function IphoneQrDetail({ result, title, script }: { result: IphoneScriptResult; title: string; script: string }) {
  const qrMarkdown = result.qr ? `![Scan with your iPhone or iPad camera](${qrSvgDataUri(result.qr)})\n\n` : "";
  const heading = title.trim() ? `# ${title.trim()}` : "# Scan to Record on iPhone or iPad";
  const markdown = [
    heading,
    "",
    qrMarkdown +
      "Point your iPhone or iPad camera at this QR code to open the script in **YapCam** with voice-following right below the lens.",
    "",
    `Link expires automatically in **${result.keepDays} days**.`,
  ].join("\n");

  return (
    <Detail
      navigationTitle="Send to iPhone Camera"
      markdown={markdown}
      metadata={
        <Detail.Metadata>
          <Detail.Metadata.Label title="Words" text={result.words.toLocaleString("en-US")} />
          <Detail.Metadata.Label
            title="Estimated Time (150 WPM)"
            text={`${formatClock(result.speakingSeconds)} (${durationWords(result.speakingSeconds)})`}
          />
          <Detail.Metadata.Separator />
          <Detail.Metadata.Link title="Handoff Page" target={result.url} text={result.url} />
          <Detail.Metadata.Link title="YapCam on App Store" target={APP_STORE_URL} text="iPhone, iPad & Mac" />
        </Detail.Metadata>
      }
      actions={
        <ActionPanel>
          <Action.OpenInBrowser title="Open Handoff Page" url={result.url} icon={Icon.Globe} />
          <Action.CopyToClipboard title="Copy iPhone Link" content={result.url} icon={Icon.Clipboard} />
          <Action.OpenInBrowser title="Open in Web Teleprompter" url={webTeleprompterUrl(script)} icon={Icon.Video} />
          <Action.OpenInBrowser title="Open in OBS Dock" url={obsDockUrl(script)} icon={Icon.Monitor} />
          <Action.OpenInBrowser title="Get YapCam on App Store" url={APP_STORE_URL} icon={Icon.Mobile} />
        </ActionPanel>
      }
    />
  );
}

export default function SendScriptCommand() {
  const prefs = getPreferenceValues<ExtensionPreferences>();
  const { push } = useNavigation();
  const [title, setTitle] = useState("");
  const [script, setScript] = useState("");
  const [wpm, setWpm] = useState<string>(prefs.defaultWpm || "150");
  const [sourceNote, setSourceNote] = useState("Paste a script or select text before opening this command.");
  const sendingQrRef = useRef(false);
  const userEditedRef = useRef(false);

  const { isLoading } = usePromise(readInitialScript, [], {
    onData: (found) => {
      if (found.text && !userEditedRef.current) {
        setScript(found.text);
        setSourceNote(
          found.from === "selection" ? "Loaded from your current text selection." : "Loaded from your clipboard.",
        );
      }
    },
  });

  const words = effectiveWordCount(script);
  const numericWpm = Number(wpm) || 150;
  const secs = speakingSeconds(script, numericWpm);

  async function handleOpenWeb() {
    if (!script.trim()) {
      await showToast({ style: Toast.Style.Failure, title: "Enter or paste a script first" });
      return;
    }
    const truncated = isScriptTruncated(script);
    await open(webTeleprompterUrl(script));
    await showToast({
      style: truncated ? Toast.Style.Animated : Toast.Style.Success,
      title: truncated ? "Opened in Web Teleprompter (truncated)" : "Opened in YapCam Web Teleprompter",
      message: truncated
        ? `Scripts in URL links are limited to ${MAX_FRAGMENT_CHARS.toLocaleString("en-US")} characters.`
        : undefined,
    });
  }

  async function handleOpenObsDock() {
    if (!script.trim()) {
      await showToast({ style: Toast.Style.Failure, title: "Enter or paste a script first" });
      return;
    }
    const truncated = isScriptTruncated(script);
    await open(obsDockUrl(script));
    await showToast({
      style: truncated ? Toast.Style.Animated : Toast.Style.Success,
      title: truncated ? "Opened in OBS Dock (truncated)" : "Opened in YapCam OBS Dock",
      message: truncated
        ? `Scripts in URL links are limited to ${MAX_FRAGMENT_CHARS.toLocaleString("en-US")} characters.`
        : undefined,
    });
  }

  async function handleSendIphoneQr() {
    if (sendingQrRef.current) return;
    if (!script.trim()) {
      await showToast({ style: Toast.Style.Failure, title: "Enter or paste a script first" });
      return;
    }
    sendingQrRef.current = true;
    const toast = await showToast({ style: Toast.Style.Animated, title: "Creating iPhone QR code..." });
    try {
      const result = await createIphoneScriptLink(script, title);
      toast.style = Toast.Style.Success;
      toast.title = "QR code ready to scan";
      push(<IphoneQrDetail result={result} title={title} script={script} />);
    } catch (error) {
      await showFailureToast(error, { title: "Could not create iPhone link" });
    } finally {
      sendingQrRef.current = false;
    }
  }

  return (
    <Form
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Open in Web Teleprompter" icon={Icon.Video} onSubmit={handleOpenWeb} />
          <Action
            title="Send to iPhone Camera (QR)"
            icon={Icon.Mobile}
            shortcut={{
              macOS: { modifiers: ["cmd", "shift"], key: "i" },
              Windows: { modifiers: ["ctrl", "shift"], key: "i" },
            }}
            onAction={handleSendIphoneQr}
          />
          <Action
            title="Open in OBS Dock"
            icon={Icon.Monitor}
            shortcut={Keyboard.Shortcut.Common.OpenWith}
            onAction={handleOpenObsDock}
          />
          <Action.OpenInBrowser title="Get YapCam on App Store" url={APP_STORE_URL} icon={Icon.AppWindow} />
        </ActionPanel>
      }
    >
      <Form.Description
        title="Ready to Read"
        text={
          words > 0
            ? `${words.toLocaleString("en-US")} words · ${formatClock(secs)} (${durationWords(secs)}) at ${numericWpm} WPM. ${sourceNote}`
            : sourceNote
        }
      />
      <Form.TextField
        id="title"
        title="Title"
        placeholder="Optional script title (shown on iPhone)"
        value={title}
        onChange={setTitle}
      />
      <Form.TextArea
        id="script"
        title="Script"
        placeholder="Paste or type your talking points..."
        value={script}
        onChange={(next) => {
          userEditedRef.current = true;
          setScript(next);
        }}
      />
      <Form.Dropdown id="wpm" title="Speaking Pace" value={wpm} onChange={setWpm}>
        {PACE_PRESETS.map((preset) => (
          <Form.Dropdown.Item
            key={preset.id}
            value={String(preset.wpm)}
            title={`${preset.wpm} WPM (${preset.label})`}
          />
        ))}
      </Form.Dropdown>
    </Form>
  );
}
