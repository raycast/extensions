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

interface ScrapeResult {
  markdown?: string;
  content?: string;
  html?: string;
  title?: string;
}

function ScrapeResultView({
  markdown,
  url,
  onBack,
}: {
  markdown: string;
  url: string;
  onBack: () => void;
}) {
  return (
    <Detail
      markdown={markdown}
      navigationTitle={`Markdown: ${url}`}
      actions={
        <ActionPanel>
          <Action.CopyToClipboard title="Copy Markdown" content={markdown} />
          <Action.Paste title="Paste Markdown" content={markdown} />
          <Action.OpenInBrowser title="Open Original URL" url={url} />
          <Action
            title="Scrape Another URL"
            icon={Icon.Globe}
            onAction={onBack}
          />
        </ActionPanel>
      }
    />
  );
}

export default function ScrapeUrlCommand() {
  const { push, pop } = useNavigation();
  const {
    data: apiKey,
    isLoading: checkingKey,
    revalidate,
  } = usePromise(resolveApiKey, []);
  const { data: clipboardText, isLoading: readingClipboard } =
    usePromise(async () => {
      const text = (await Clipboard.readText())?.trim() || "";
      return /^https?:\/\//i.test(text) ? text : "";
    }, []);

  const [isLoading, setIsLoading] = useState(false);
  const inFlightRef = useRef(false);

  if (!checkingKey && !apiKey) {
    return <ConnectView onConnected={revalidate} />;
  }

  async function handleSubmit(values: { url: string; mode: string }) {
    const url = values.url.trim();
    if (!/^https?:\/\//i.test(url)) {
      await showFailureToast("Enter a valid http:// or https:// URL", {
        title: "Invalid URL",
      });
      return;
    }
    if (inFlightRef.current) return;
    inFlightRef.current = true;
    setIsLoading(true);
    try {
      const toast = await showToast({
        style: Toast.Style.Animated,
        title: "Scraping webpage to Markdown...",
      });
      const params: Record<string, unknown> = { url, output: "markdown" };
      if (values.mode !== "auto") params.mode = values.mode;
      const { data } = await callAgent<ScrapeResult>("scrape", params);
      const md =
        data.markdown ||
        data.content ||
        data.html ||
        JSON.stringify(data, null, 2);
      toast.style = Toast.Style.Success;
      toast.title = "Scraped to Markdown";
      push(<ScrapeResultView markdown={md} url={url} onBack={pop} />);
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
      await showFailureToast(err, { title: "Scrape failed" });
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
            title="Scrape to Markdown"
            icon={Icon.Document}
            onSubmit={handleSubmit}
          />
        </ActionPanel>
      }
    >
      <Form.TextField
        id="url"
        title="Webpage URL"
        placeholder="https://example.com/docs"
        defaultValue={clipboardText || ""}
      />
      <Form.Dropdown id="mode" title="Rendering Mode" defaultValue="auto">
        <Form.Dropdown.Item
          value="auto"
          title="Auto (Fast first, JS fallback)"
        />
        <Form.Dropdown.Item value="fast" title="Fast (1 credit)" />
        <Form.Dropdown.Item value="thorough" title="Thorough JS / Anti-bot" />
      </Form.Dropdown>
    </Form>
  );
}
