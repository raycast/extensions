import {
  Action,
  ActionPanel,
  Clipboard,
  Detail,
  Form,
  Icon,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { useRef, useState } from "react";
import { ConnectView } from "./components/ConnectView";
import { CreditsExhaustedView } from "./components/CreditsExhaustedView";
import { callAgent, resolveApiKey, SuprsonicApiError } from "./lib/suprsonic";

interface VideoInfoResult {
  title?: string;
  captions?: string | { text?: string; transcript?: string };
  transcript?: string;
}

function TranscriptResultView({
  title,
  text,
  url,
  onBack,
}: {
  title: string;
  text: string;
  url: string;
  onBack: () => void;
}) {
  const markdown = `# ${title}\n\n${text}`;
  return (
    <Detail
      markdown={markdown}
      navigationTitle={title}
      actions={
        <ActionPanel>
          <Action.CopyToClipboard title="Copy Transcript" content={text} />
          <Action.Paste title="Paste Transcript" content={text} />
          <Action.OpenInBrowser title="Open Video" url={url} />
          <Action
            title="Fetch Another Video"
            icon={Icon.Video}
            onAction={onBack}
          />
        </ActionPanel>
      }
    />
  );
}

export default function VideoTranscriptCommand() {
  const { push, pop } = useNavigation();
  const {
    data: apiKey,
    isLoading: checkingKey,
    revalidate,
  } = usePromise(resolveApiKey, []);
  const { data: clipboardUrl, isLoading: readingClipboard } =
    usePromise(async () => {
      const text = (await Clipboard.readText())?.trim() || "";
      return /(youtube\.com|youtu\.be|tiktok\.com)/i.test(text) ? text : "";
    }, []);

  const [isLoading, setIsLoading] = useState(false);
  const inFlightRef = useRef(false);

  if (!checkingKey && !apiKey) {
    return <ConnectView onConnected={revalidate} />;
  }

  async function handleSubmit(values: {
    url: string;
    lang: string;
    timestamps: boolean;
  }) {
    const url = values.url.trim();
    if (!url) {
      await showFailureToast("Enter a YouTube or TikTok video URL", {
        title: "Missing Video URL",
      });
      return;
    }
    if (inFlightRef.current) return;
    inFlightRef.current = true;
    setIsLoading(true);
    try {
      const toast = await showToast({
        style: Toast.Style.Animated,
        title: "Fetching video transcript...",
      });
      const { data } = await callAgent<VideoInfoResult>("video-info", {
        url,
        captions: values.lang.trim() || "en",
        caption_times: values.timestamps,
      });
      const text =
        typeof data.captions === "string"
          ? data.captions
          : data.captions?.text ||
            data.captions?.transcript ||
            data.transcript ||
            "";
      if (!text.trim()) {
        await showFailureToast(
          "Try a video with captions in the selected language.",
          {
            title: "No captions available for this video",
          },
        );
        return;
      }
      toast.style = Toast.Style.Success;
      toast.title = "Transcript ready";
      push(
        <TranscriptResultView
          title={data.title || "Video Transcript"}
          text={text.trim()}
          url={url}
          onBack={pop}
        />,
      );
    } catch (err) {
      if (err instanceof SuprsonicApiError && err.status === 402) {
        push(
          <CreditsExhaustedView
            message={err.message}
            links={err.billingLinks}
            onRetry={() => {
              pop();
              void handleSubmit(values);
            }}
          />,
        );
        return;
      }
      await showFailureToast(err, { title: "Transcript failed" });
    } finally {
      inFlightRef.current = false;
      setIsLoading(false);
    }
  }

  // A field takes its default once, when it first appears, so the form waits for the clipboard.
  if (readingClipboard) return <Form isLoading />;

  return (
    <Form
      isLoading={checkingKey || isLoading}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Get Transcript (1 Credit)"
            icon={Icon.Text}
            onSubmit={handleSubmit}
          />
        </ActionPanel>
      }
    >
      <Form.TextField
        id="url"
        title="Video URL"
        placeholder="https://www.youtube.com/watch?v=jNQXAC9IVRw"
        defaultValue={clipboardUrl || ""}
      />
      <Form.TextField
        id="lang"
        title="Caption Language"
        placeholder="en"
        defaultValue="en"
      />
      <Form.Checkbox
        id="timestamps"
        label="Include timestamps"
        defaultValue={true}
      />
    </Form>
  );
}
