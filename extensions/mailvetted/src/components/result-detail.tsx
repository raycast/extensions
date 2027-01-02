import { Action, ActionPanel, Detail, Icon, Keyboard, openExtensionPreferences } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useRef } from "react";
import { verifyEmail, spentFor, usingTestKey } from "../lib/api";
import { MailvettedError, type VerifyResult } from "../lib/client";
import { formatWhen } from "../lib/history";
import { STATES, reasonText, stateOf, yesNo } from "../lib/labels";

type Verify = (email: string) => Promise<VerifyResult>;
/** What a parent can hook into: its own way to run a check, and a callback for the result. */
type Hooks = { verify?: Verify; onVerified?: (r: VerifyResult) => void };

const DOCS_URL = "https://mailvetted.com/docs/api#fields";

function markdown(result: VerifyResult, verifiedAt?: number): string {
  const s = STATES[stateOf(result.state)];
  const reason = reasonText(result.reason);
  const lines = [`# ${s.label}`, "", `\`${result.email}\``, "", `**${reason}**`];
  // The state hint explains the category; skip it when it would only repeat the reason.
  if (s.hint !== reason) lines.push("", s.hint);
  if (result.did_you_mean) {
    lines.push("", `> Did you mean **${result.did_you_mean}**? Press ⌘ ↵ (Ctrl ↵ on Windows) to verify it.`);
  }
  if (result.state === "unknown") {
    lines.push("", "_Unknown results are not charged._");
  }
  if (verifiedAt) {
    lines.push("", `_Saved result from ${formatWhen(verifiedAt)}. Verify again for a fresh check._`);
  }
  return lines.join("\n");
}

function Metadata({ result, credits }: { result: VerifyResult; credits?: number }) {
  const s = STATES[stateOf(result.state)];
  return (
    <Detail.Metadata>
      <Detail.Metadata.TagList title="State">
        <Detail.Metadata.TagList.Item text={s.label} color={s.color} />
      </Detail.Metadata.TagList>
      <Detail.Metadata.Label title="Score" text={`${result.score ?? 0} / 100`} />
      <Detail.Metadata.Label title="Reason code" text={result.reason || "—"} />
      {result.did_you_mean ? <Detail.Metadata.Label title="Did you mean" text={result.did_you_mean} /> : null}
      <Detail.Metadata.Separator />
      <Detail.Metadata.Label title="Domain" text={result.domain || "—"} />
      <Detail.Metadata.Label title="Mail provider" text={result.smtp_provider || "—"} />
      <Detail.Metadata.Label title="MX record" text={result.mx_record || "—"} />
      <Detail.Metadata.Separator />
      <Detail.Metadata.Label title="Catch-all domain" text={yesNo(result.accept_all)} />
      <Detail.Metadata.Label title="Disposable" text={yesNo(result.disposable)} />
      <Detail.Metadata.Label title="Role address" text={yesNo(result.role)} />
      <Detail.Metadata.Label title="Free provider" text={yesNo(result.free)} />
      {credits !== undefined ? (
        <>
          <Detail.Metadata.Separator />
          <Detail.Metadata.Label title="Credits spent" text={String(credits)} />
        </>
      ) : null}
      <Detail.Metadata.Separator />
      <Detail.Metadata.Link title="Reference" target={DOCS_URL} text="What the fields mean" />
    </Detail.Metadata>
  );
}

function ResultActions({
  result,
  verify,
  onVerified,
  onRefresh,
}: Hooks & {
  result: VerifyResult;
  onRefresh?: () => void;
}) {
  return (
    <ActionPanel>
      <ActionPanel.Section>
        <Action.CopyToClipboard title="Copy Email" content={result.email} />
        {/* Second action: Raycast assigns ⌘↵ / Ctrl+↵ to it automatically. */}
        {result.did_you_mean ? (
          <Action.Push
            title={`Verify ${result.did_you_mean}`}
            icon={Icon.Wand}
            target={<ResultDetail email={result.did_you_mean} verify={verify} onVerified={onVerified} />}
          />
        ) : null}
        {result.did_you_mean ? (
          <Action.CopyToClipboard title="Copy Suggested Email" content={result.did_you_mean} />
        ) : null}
        {onRefresh ? (
          <Action
            title="Verify Again"
            icon={Icon.ArrowClockwise}
            shortcut={Keyboard.Shortcut.Common.Refresh}
            onAction={onRefresh}
          />
        ) : null}
      </ActionPanel.Section>
      <ActionPanel.Section>
        <Action.CopyToClipboard
          title="Copy Result as JSON"
          content={JSON.stringify(result, null, 2)}
          shortcut={Keyboard.Shortcut.Common.Copy}
        />
        <Action.OpenInBrowser title="Open Field Reference" url={DOCS_URL} />
      </ActionPanel.Section>
    </ActionPanel>
  );
}

/** Verifies `email` when opened and shows the result. */
export function ResultDetail({ email, verify = verifyEmail, onVerified }: Hooks & { email: string }) {
  // Keep the latest callback without re-running the request when the parent re-renders.
  const callback = useRef(onVerified);
  callback.current = onVerified;

  const { data, error, isLoading, revalidate } = usePromise(verify, [email], {
    onData: (result) => callback.current?.(result),
    failureToastOptions: { title: "Verification failed" },
  });

  if (error) {
    const needsKey = error instanceof MailvettedError && error.needsKey;
    return (
      <Detail
        markdown={`# Could not verify\n\n\`${email}\`\n\n${error.message}`}
        actions={
          <ActionPanel>
            {needsKey ? (
              <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
            ) : (
              // Hidden while a request is running, so a second press can't start (and pay for) another check.
              !isLoading && <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={revalidate} />
            )}
            <Action.CopyToClipboard title="Copy Email" content={email} />
          </ActionPanel>
        }
      />
    );
  }

  if (!data) {
    const note = usingTestKey() ? " Test key: sample result, no credits spent." : "";
    return (
      <Detail
        isLoading={isLoading}
        markdown={`# Verifying…\n\n\`${email}\`\n\nChecking the domain and the mailbox.${note}`}
      />
    );
  }

  return (
    <Detail
      isLoading={isLoading}
      markdown={markdown(data)}
      metadata={<Metadata result={data} credits={spentFor(data)} />}
      actions={
        <ResultActions
          result={data}
          verify={verify}
          onVerified={onVerified}
          onRefresh={isLoading ? undefined : revalidate}
        />
      }
    />
  );
}

/** A saved result from history: no request until the user asks to verify again. */
export function SavedDetail({
  result,
  verifiedAt,
  verify,
  onVerified,
}: Hooks & {
  result: VerifyResult;
  verifiedAt: number;
}) {
  return (
    <Detail
      navigationTitle={result.email}
      markdown={markdown(result, verifiedAt)}
      metadata={<Metadata result={result} />}
      actions={
        <ActionPanel>
          <Action.Push
            title="Verify Again"
            icon={Icon.ArrowClockwise}
            target={<ResultDetail email={result.email} verify={verify} onVerified={onVerified} />}
          />
          {result.did_you_mean ? (
            <Action.Push
              title={`Verify ${result.did_you_mean}`}
              icon={Icon.Wand}
              target={<ResultDetail email={result.did_you_mean} verify={verify} onVerified={onVerified} />}
            />
          ) : null}
          <Action.CopyToClipboard title="Copy Email" content={result.email} />
          <Action.CopyToClipboard
            title="Copy Result as JSON"
            content={JSON.stringify(result, null, 2)}
            shortcut={Keyboard.Shortcut.Common.Copy}
          />
        </ActionPanel>
      }
    />
  );
}
