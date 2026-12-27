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

function EmailVerdictView({
  email,
  data,
  onBack,
}: {
  email: string;
  data: Record<string, unknown>;
  onBack: () => void;
}) {
  const json = JSON.stringify(data, null, 2);
  const status = String(
    data.status || data.result || data.verdict || "checked",
  );
  const markdown = [
    "# " + email,
    "",
    `Status: **${status}**`,
    "",
    "```json",
    json,
    "```",
  ].join("\n");
  return (
    <Detail
      markdown={markdown}
      navigationTitle={`Email Verification: ${email}`}
      actions={
        <ActionPanel>
          <Action.CopyToClipboard title="Copy Verdict JSON" content={json} />
          <Action.CopyToClipboard title="Copy Email Address" content={email} />
          <Action
            title="Verify Another Email"
            icon={Icon.Envelope}
            onAction={onBack}
          />
        </ActionPanel>
      }
    />
  );
}

export default function VerifyEmailCommand() {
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

  async function handleSubmit(values: { email: string }) {
    const email = values.email.trim();
    if (!email || !email.includes("@")) {
      await showFailureToast("Enter a valid email address", {
        title: "Invalid Email",
      });
      return;
    }
    if (inFlightRef.current) return;
    inFlightRef.current = true;
    setIsLoading(true);
    try {
      const toast = await showToast({
        style: Toast.Style.Animated,
        title: `Verifying ${email}...`,
      });
      const { data } = await callAgent<Record<string, unknown>>(
        "email-verify",
        { email },
      );
      toast.style = Toast.Style.Success;
      toast.title = "Verification complete";
      push(<EmailVerdictView email={email} data={data} onBack={pop} />);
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
      await showFailureToast(err, { title: "Verification failed" });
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
            title="Verify Email (1 Credit)"
            icon={Icon.CheckCircle}
            onSubmit={handleSubmit}
          />
        </ActionPanel>
      }
    >
      <Form.TextField
        id="email"
        title="Email Address"
        placeholder="support@suprsonic.ai"
      />
    </Form>
  );
}
