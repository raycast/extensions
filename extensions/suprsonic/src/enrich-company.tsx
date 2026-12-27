import {
  Action,
  ActionPanel,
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

function CompanyDetailView({
  domain,
  data,
  onBack,
}: {
  domain: string;
  data: Record<string, unknown>;
  onBack: () => void;
}) {
  const json = JSON.stringify(data, null, 2);
  const name = String(data.name || data.company_name || domain);
  const desc = String(data.description || data.summary || "");
  const markdown = [
    "# " + name,
    "",
    ...(desc ? [desc, ""] : []),
    "```json",
    json,
    "```",
  ].join("\n");
  return (
    <Detail
      markdown={markdown}
      navigationTitle={name}
      actions={
        <ActionPanel>
          <Action.CopyToClipboard title="Copy JSON" content={json} />
          <Action.OpenInBrowser
            title="Open Website"
            url={`https://${domain}`}
          />
          <Action
            title="Enrich Another Company"
            icon={Icon.Building}
            onAction={onBack}
          />
        </ActionPanel>
      }
    />
  );
}

export default function EnrichCompanyCommand() {
  const { push, pop } = useNavigation();
  const {
    data: apiKey,
    isLoading: checkingKey,
    revalidate,
  } = usePromise(resolveApiKey, []);
  const [isLoading, setIsLoading] = useState(false);
  const inFlightRef = useRef(false);

  if (!checkingKey && !apiKey) {
    return <ConnectView onConnected={revalidate} />;
  }

  async function handleSubmit(values: { domain: string }) {
    const domain = values.domain
      .trim()
      .replace(/^https?:\/\//i, "")
      .replace(/\/.*$/, "");
    if (!domain || !domain.includes(".")) {
      await showFailureToast("Enter a valid company domain (e.g. stripe.com)", {
        title: "Invalid Domain",
      });
      return;
    }
    if (inFlightRef.current) return;
    inFlightRef.current = true;
    setIsLoading(true);
    try {
      const toast = await showToast({
        style: Toast.Style.Animated,
        title: `Enriching ${domain}...`,
      });
      const { data } = await callAgent<Record<string, unknown>>("companies", {
        domain,
      });
      toast.style = Toast.Style.Success;
      toast.title = `Enriched ${domain}`;
      push(<CompanyDetailView domain={domain} data={data} onBack={pop} />);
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
      await showFailureToast(err, { title: "Enrichment failed" });
    } finally {
      inFlightRef.current = false;
      setIsLoading(false);
    }
  }

  return (
    <Form
      isLoading={checkingKey || isLoading}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Enrich Company"
            icon={Icon.Building}
            onSubmit={handleSubmit}
          />
        </ActionPanel>
      }
    >
      <Form.TextField
        id="domain"
        title="Company Domain"
        placeholder="stripe.com"
      />
    </Form>
  );
}
