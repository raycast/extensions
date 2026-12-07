import {
  Action,
  ActionPanel,
  Clipboard,
  Color,
  Detail,
  Form,
  Icon,
  Toast,
  getPreferenceValues,
  openExtensionPreferences,
  showToast,
  useNavigation,
} from "@raycast/api";
import { FormValidation, showFailureToast, useForm } from "@raycast/utils";
import { useState } from "react";
import {
  DEFAULT_WEBHOOK_TOLERANCE_SECONDS,
  PAYMOS_WEBHOOK_SIGNATURE_HEADER,
  buildWebhookSignatureHeader,
  formatUnixTimestamp,
  formatUnixTimestampIso,
  verifyWebhookSignature,
  type WebhookVerificationResult,
} from "./api/paymos";

type WebhookToolMode = "verify" | "sign";

interface WebhookFormValues {
  secret: string;
  secondarySecret: string;
  signatureHeader: string;
  timestamp: string;
  toleranceSeconds: string;
  nowSeconds: string;
  rawBody: string;
}

function formatTimestampMarkdown(timestampSeconds: number): string {
  const iso = formatUnixTimestampIso(timestampSeconds);
  return iso ? `\`${timestampSeconds}\` (${iso})` : `\`${timestampSeconds}\``;
}

function tryFormatEventPreview(rawBody: string): {
  summaryLines: string[];
  prettyJson?: string;
} {
  try {
    const parsed: unknown = JSON.parse(rawBody);
    const summaryLines: string[] = [];
    if (parsed !== null && typeof parsed === "object" && !Array.isArray(parsed)) {
      const record = parsed as Record<string, unknown>;
      if (typeof record.event_id === "string") summaryLines.push(`- **Event ID:** \`${record.event_id}\``);
      if (typeof record.event_type === "string") summaryLines.push(`- **Event Type:** \`${record.event_type}\``);
      if (typeof record.version === "number") summaryLines.push(`- **Schema Version:** \`${record.version}\``);
      if (typeof record.occurred_at === "number") {
        summaryLines.push(`- **Occurred At:** ${formatTimestampMarkdown(record.occurred_at)}`);
      }
    }
    return { summaryLines, prettyJson: JSON.stringify(parsed, null, 2) };
  } catch {
    return { summaryLines: [] };
  }
}

function VerifyResultDetail({
  result,
  signatureHeader,
  rawBody,
  toleranceSeconds,
}: {
  result: WebhookVerificationResult;
  signatureHeader: string;
  rawBody: string;
  toleranceSeconds: number;
}) {
  const { pop } = useNavigation();
  const preview = tryFormatEventPreview(rawBody);
  const lines: string[] = [];

  if (result.valid) {
    lines.push(
      "# Signature Valid",
      "",
      `Verified offline using constant-time \`HMAC-SHA256(secret, "\${t}.\${rawBody}")\`.`,
      "",
      `- **Header:** \`${PAYMOS_WEBHOOK_SIGNATURE_HEADER}\``,
      `- **Matched Signature:** \`v1[${result.matchedIndex + 1}/${result.signatureCount}]\` (\`${result.matchedSignature}\`)`,
      `- **Timestamp:** ${formatTimestampMarkdown(result.timestamp)}`,
      `- **Clock Skew:** \`${result.skewSeconds}s\` (within \`${toleranceSeconds}s\` replay window)`,
    );
  } else {
    lines.push("# Signature Invalid", "", `**Reason:** \`${result.reason}\``, "", result.message);
    if (result.timestamp !== undefined) {
      lines.push("", `- **Header Timestamp:** ${formatTimestampMarkdown(result.timestamp)}`);
    }
    if (result.skewSeconds !== undefined) {
      lines.push(`- **Clock Skew:** \`${result.skewSeconds}s\` (replay window: \`${toleranceSeconds}s\`)`);
    }
  }

  if (preview.summaryLines.length > 0) {
    lines.push("", "## Parsed Event Envelope", ...preview.summaryLines);
  }
  if (preview.prettyJson) {
    lines.push("", "## Payload Preview", "```json", preview.prettyJson, "```");
  }

  return (
    <Detail
      markdown={lines.join("\n")}
      metadata={
        <Detail.Metadata>
          <Detail.Metadata.TagList title="Verification">
            <Detail.Metadata.TagList.Item
              text={result.valid ? "Valid" : "Invalid"}
              color={result.valid ? Color.Green : Color.Red}
            />
            {!result.valid && <Detail.Metadata.TagList.Item text={result.reason} color={Color.Orange} />}
          </Detail.Metadata.TagList>
          <Detail.Metadata.Label title="Header Name" text={PAYMOS_WEBHOOK_SIGNATURE_HEADER} />
          <Detail.Metadata.Label title="Replay Window" text={`${toleranceSeconds}s`} />
          {result.valid && (
            <>
              <Detail.Metadata.Label
                title="Matched v1 Entry"
                text={`${result.matchedIndex + 1} of ${result.signatureCount}`}
              />
              <Detail.Metadata.Label title="Skew" text={`${result.skewSeconds}s`} />
            </>
          )}
          <Detail.Metadata.Label title="Execution" text="100% Local Offline (node:crypto)" />
        </Detail.Metadata>
      }
      actions={
        <ActionPanel>
          <Action title="Verify Another Webhook" icon={Icon.ArrowLeft} onAction={() => pop()} />
          <Action.CopyToClipboard title="Copy Signature Header" content={signatureHeader} />
          {result.valid && (
            <Action.CopyToClipboard title="Copy Matched Signature Digest" content={result.matchedSignature} />
          )}
          <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
        </ActionPanel>
      }
    />
  );
}

function SignedHeaderDetail({
  headerValue,
  timestamp,
  rawBody,
  isDualRotation,
}: {
  headerValue: string;
  timestamp: number;
  rawBody: string;
  isDualRotation: boolean;
}) {
  const { pop } = useNavigation();
  const escapedBody = rawBody.replace(/'/g, `'\\''`);
  const curlCommand = `curl -X POST http://localhost:3000/webhooks/paymos \\\n  -H "Content-Type: application/json" \\\n  -H "${PAYMOS_WEBHOOK_SIGNATURE_HEADER}: ${headerValue}" \\\n  --data-raw '${escapedBody}'`;

  const markdown = [
    "# Signed Webhook Header",
    "",
    `The generated \`${PAYMOS_WEBHOOK_SIGNATURE_HEADER}\` header has been copied to your clipboard:`,
    "",
    "```text",
    `${PAYMOS_WEBHOOK_SIGNATURE_HEADER}: ${headerValue}`,
    "```",
    "",
    "## Local Test Command",
    "```bash",
    curlCommand,
    "```",
  ].join("\n");

  return (
    <Detail
      markdown={markdown}
      metadata={
        <Detail.Metadata>
          <Detail.Metadata.TagList title="Format">
            <Detail.Metadata.TagList.Item text="HMAC-SHA256" color={Color.Green} />
            {isDualRotation && <Detail.Metadata.TagList.Item text="Dual v1 Rotation" color={Color.Blue} />}
          </Detail.Metadata.TagList>
          <Detail.Metadata.Label title="Header Name" text={PAYMOS_WEBHOOK_SIGNATURE_HEADER} />
          <Detail.Metadata.Label title="Timestamp" text={formatUnixTimestamp(timestamp)} />
          <Detail.Metadata.Label title="Payload Bytes" text={`${Buffer.byteLength(rawBody, "utf8")} bytes`} />
        </Detail.Metadata>
      }
      actions={
        <ActionPanel>
          <Action.CopyToClipboard title="Copy X-Webhook-Signature Value" content={headerValue} icon={Icon.Clipboard} />
          <Action.CopyToClipboard
            title="Copy Full Header Line"
            content={`${PAYMOS_WEBHOOK_SIGNATURE_HEADER}: ${headerValue}`}
          />
          <Action.CopyToClipboard title="Copy Test Command" content={curlCommand} icon={Icon.Terminal} />
          <Action title="Sign or Verify Another" icon={Icon.ArrowLeft} onAction={() => pop()} />
        </ActionPanel>
      }
    />
  );
}

export default function VerifyWebhookCommand() {
  const preferences = getPreferenceValues<Preferences>();
  const { push } = useNavigation();
  const [mode, setMode] = useState<WebhookToolMode>("verify");

  const { handleSubmit, itemProps, setValidationError } = useForm<WebhookFormValues>({
    initialValues: {
      secret: preferences.webhookSecret ?? "",
      secondarySecret: "",
      signatureHeader: "",
      timestamp: "",
      toleranceSeconds: String(DEFAULT_WEBHOOK_TOLERANCE_SECONDS),
      nowSeconds: "",
      rawBody: "",
    },
    validation:
      mode === "verify"
        ? {
            secret: (value) => (!value?.trim() ? "Webhook signing secret is required (whsec_...)" : undefined),
            signatureHeader: (value) =>
              !value?.trim() ? `Paste the ${PAYMOS_WEBHOOK_SIGNATURE_HEADER} header value` : undefined,
            toleranceSeconds: (value) => {
              const tolText = value?.trim() || String(DEFAULT_WEBHOOK_TOLERANCE_SECONDS);
              const parsed = Number(tolText);
              if (!/^\d+$/.test(tolText) || !Number.isSafeInteger(parsed) || parsed < 0) {
                return "Replay window must be a non-negative integer (seconds)";
              }
            },
            nowSeconds: (value) => {
              const nowText = value?.trim() ?? "";
              if (nowText === "") return undefined;
              const parsed = Number(nowText);
              if (!/^\d+$/.test(nowText) || !Number.isSafeInteger(parsed) || parsed <= 0) {
                return "Reference Unix time must be a positive integer";
              }
            },
            rawBody: FormValidation.Required,
          }
        : {
            secret: (value) => (!value?.trim() ? "Webhook signing secret is required (whsec_...)" : undefined),
            timestamp: (value) => {
              const tsText = value?.trim() ?? "";
              if (tsText === "") return undefined;
              const parsed = Number(tsText);
              if (!/^\d+$/.test(tsText) || !Number.isSafeInteger(parsed) || parsed <= 0) {
                return "Unix timestamp must be a positive integer";
              }
            },
            rawBody: FormValidation.Required,
          },
    async onSubmit(values) {
      if (mode === "verify") {
        try {
          const secret = (values.secret ?? "").trim();
          const rawBody = values.rawBody ?? "";
          const header = (values.signatureHeader ?? "").trim();
          const tolText = (values.toleranceSeconds ?? "").trim() || String(DEFAULT_WEBHOOK_TOLERANCE_SECONDS);
          const parsedTolerance = Number(tolText);
          const nowText = (values.nowSeconds ?? "").trim();
          const nowSeconds = nowText !== "" ? Number(nowText) : Math.floor(Date.now() / 1000);

          const result = verifyWebhookSignature({
            secret,
            signatureHeader: header,
            rawBody,
            nowSeconds,
            toleranceSeconds: parsedTolerance,
          });

          await showToast({
            style: result.valid ? Toast.Style.Success : Toast.Style.Failure,
            title: result.valid ? "Webhook signature valid" : "Webhook signature invalid",
            message: result.valid ? `Matched v1[${result.matchedIndex + 1}/${result.signatureCount}]` : result.reason,
          });

          push(
            <VerifyResultDetail
              result={result}
              signatureHeader={header}
              rawBody={rawBody}
              toleranceSeconds={parsedTolerance}
            />,
          );
        } catch (error) {
          await showFailureToast(error, { title: "Failed to verify webhook signature" });
        }
        return;
      }

      try {
        const secret = (values.secret ?? "").trim();
        const rawBody = values.rawBody ?? "";
        const tsText = (values.timestamp ?? "").trim();
        const timestamp = tsText !== "" ? Number(tsText) : Math.floor(Date.now() / 1000);
        const secondarySecret = (values.secondarySecret ?? "").trim() || undefined;

        const headerValue = buildWebhookSignatureHeader({
          secret,
          timestamp,
          rawBody,
          secondarySecret,
        });

        await Clipboard.copy(headerValue);
        await showToast({
          style: Toast.Style.Success,
          title: "Signed webhook header copied",
          message: `${PAYMOS_WEBHOOK_SIGNATURE_HEADER} copied to clipboard`,
        });

        push(
          <SignedHeaderDetail
            headerValue={headerValue}
            timestamp={timestamp}
            rawBody={rawBody}
            isDualRotation={Boolean(secondarySecret)}
          />,
        );
      } catch (error) {
        await showFailureToast(error, { title: "Failed to sign webhook payload" });
      }
    },
  });

  function handleModeChange(nextValue: string) {
    setMode(nextValue as WebhookToolMode);
    setValidationError("signatureHeader", undefined);
    setValidationError("toleranceSeconds", undefined);
    setValidationError("nowSeconds", undefined);
    setValidationError("timestamp", undefined);
  }

  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title={mode === "verify" ? "Verify Signature Offline" : "Generate Signature Header"}
            icon={mode === "verify" ? Icon.Checkmark : Icon.Key}
            onSubmit={handleSubmit}
          />
          <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
        </ActionPanel>
      }
    >
      <Form.Dropdown id="mode" title="Mode" value={mode} onChange={handleModeChange}>
        <Form.Dropdown.Item value="verify" title="Verify X-Webhook-Signature Header" icon={Icon.Shield} />
        <Form.Dropdown.Item value="sign" title="Sign Raw Payload (Generate Header)" icon={Icon.Key} />
      </Form.Dropdown>

      <Form.PasswordField
        title="Webhook Secret"
        placeholder="whsec_..."
        info="Processed strictly in memory with Node.js crypto. Never persisted or sent over the network."
        {...itemProps.secret}
      />

      {mode === "verify" ? (
        <>
          <Form.TextField
            title={PAYMOS_WEBHOOK_SIGNATURE_HEADER}
            placeholder="t=1700000000,v1=<64-hex>[,v1=<64-hex>]"
            info="Supports dual-v1 secret rotation headers and rejects duplicate t= timestamps."
            {...itemProps.signatureHeader}
          />
          <Form.TextField title="Replay Window (Seconds)" placeholder="300" {...itemProps.toleranceSeconds} />
          <Form.TextField
            title="Reference Unix Time (Optional)"
            placeholder="1700000000 (leave blank for current UTC time)"
            info="Optional override in Unix seconds when replaying archived fixtures."
            {...itemProps.nowSeconds}
          />
        </>
      ) : (
        <>
          <Form.TextField
            title="Unix Timestamp (Optional)"
            placeholder="1700000000 (leave blank for current UTC time)"
            {...itemProps.timestamp}
          />
          <Form.PasswordField
            title="Secondary Secret (Optional)"
            placeholder="whsec_... (adds a second v1= for rotation testing)"
            {...itemProps.secondarySecret}
          />
        </>
      )}

      <Form.TextArea
        title="Raw Payload Body"
        placeholder='{"event_id":"evt_123","event_type":"invoice.paid","version":1,"occurred_at":1700000000,"data":{"invoice_id":"inv_123"}}'
        info="Exact UTF-8 payload string. Do not pretty-print or re-serialize before verifying."
        {...itemProps.rawBody}
      />

      <Form.Description
        title="Offline Verification"
        text="Runs locally with node:crypto timingSafeEqual. Supports dual-v1 secret rotation and Paymos canonical t=<unix>,v1=<hex> headers."
      />
    </Form>
  );
}
