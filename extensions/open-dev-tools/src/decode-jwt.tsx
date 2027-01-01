import {
  Action,
  ActionPanel,
  Clipboard,
  Color,
  Detail,
  Form,
  Icon,
  Keyboard,
  showToast,
  Toast,
} from "@raycast/api";
import { useCallback, useEffect, useRef, useState } from "react";
import { OdtInstallErrorDetail } from "./lib/error-detail";
import {
  codeBlock,
  evalOdt,
  formatRelativeExpiry,
  OdtNotFoundError,
  snippetPreview,
  truncatePreview,
} from "./lib/odt";
import { openAppTool } from "./lib/open-app";

interface AuthResult {
  ok: boolean;
  error?: string;
  scheme?: string;
  left_title?: string;
  left_json?: string;
  right_title?: string;
  right_json?: string;
  redacted_json?: string;
  status?: string;
  is_error?: boolean;
  exp_epoch?: number;
  has_exp?: boolean;
}

function prettyJson(raw: string): string {
  try {
    return JSON.stringify(JSON.parse(raw), null, 2);
  } catch {
    return raw;
  }
}

function isAbortErr(e: unknown): boolean {
  if (!e || typeof e !== "object") return false;
  const err = e as { name?: string; code?: string };
  return err.name === "AbortError" || err.code === "ABORT_ERR";
}

function JwtBreakdownDetail({
  result,
  initialReveal,
}: {
  result: AuthResult;
  initialReveal: boolean;
}) {
  const [reveal, setReveal] = useState(initialReveal);
  const scheme = (result.scheme ?? "jwt").toLowerCase();
  const isJwt = scheme === "jwt";
  const headerPretty = prettyJson(result.left_json ?? "");
  const redactedPretty = prettyJson(result.redacted_json ?? "");
  const unredactedPretty = prettyJson(
    result.right_json ?? result.redacted_json ?? "",
  );
  const shownPayload = truncatePreview(
    reveal ? unredactedPretty : redactedPretty,
  );
  const shownHeader = truncatePreview(headerPretty);

  let alg = "";
  let kid = "";
  if (result.left_json) {
    try {
      const hdr = JSON.parse(result.left_json) as {
        alg?: string;
        kid?: string;
      };
      if (hdr.alg) alg = String(hdr.alg);
      if (hdr.kid) kid = String(hdr.kid);
    } catch {
      // Ignore
    }
  }
  let iss = "";
  if (result.right_json) {
    try {
      const pay = JSON.parse(result.right_json) as { iss?: string };
      if (pay.iss) iss = String(pay.iss);
    } catch {
      // Ignore
    }
  }

  const expiry =
    isJwt && result.has_exp && typeof result.exp_epoch === "number"
      ? formatRelativeExpiry(result.exp_epoch)
      : null;
  const algIsNone = alg.toLowerCase() === "none";

  const sections: string[] = [
    `## ${isJwt ? "JWT" : "HTTP Basic"} Inspection (${reveal ? "Unredacted" : "Redacted"})`,
    "",
    `### ${result.right_title || "Payload"}`,
    codeBlock(shownPayload.text, "json"),
  ];
  if (isJwt && headerPretty) {
    sections.push(
      "",
      `### ${result.left_title || "Header"}`,
      codeBlock(shownHeader.text, "json"),
    );
  }

  return (
    <Detail
      navigationTitle={isJwt ? "JWT Inspector" : "HTTP Basic Auth"}
      markdown={sections.join("\n")}
      metadata={
        <Detail.Metadata>
          <Detail.Metadata.Label
            title="Scheme"
            text={isJwt ? "JWT (Bearer)" : "HTTP Basic"}
          />
          {isJwt ? (
            <Detail.Metadata.TagList title="Expiry">
              {expiry ? (
                <Detail.Metadata.TagList.Item
                  text={expiry.label}
                  color={expiry.expired ? Color.Red : Color.Green}
                />
              ) : (
                <Detail.Metadata.TagList.Item
                  text="No exp Claim"
                  color={Color.Orange}
                />
              )}
            </Detail.Metadata.TagList>
          ) : (
            <Detail.Metadata.TagList title="Status">
              <Detail.Metadata.TagList.Item
                text="Decoded Offline"
                color={Color.Green}
              />
            </Detail.Metadata.TagList>
          )}
          {alg ? (
            <Detail.Metadata.TagList title="Algorithm">
              <Detail.Metadata.TagList.Item
                text={algIsNone ? "none (Unsigned!)" : alg}
                color={algIsNone ? Color.Red : Color.Blue}
              />
            </Detail.Metadata.TagList>
          ) : null}
          {expiry || iss || kid ? <Detail.Metadata.Separator /> : null}
          {expiry ? (
            <Detail.Metadata.Label title="Expires At" text={expiry.isoDate} />
          ) : null}
          {iss ? (
            <Detail.Metadata.Label title="Issuer (iss)" text={iss} />
          ) : null}
          {kid ? (
            <Detail.Metadata.Label title="Key ID (kid)" text={kid} />
          ) : null}
        </Detail.Metadata>
      }
      actions={
        <ActionPanel>
          {reveal || !isJwt ? (
            <>
              <Action.CopyToClipboard
                title="Copy Unredacted JSON (Concealed)"
                icon={Icon.Key}
                content={unredactedPretty}
                concealed
              />
              <Action.CopyToClipboard
                title="Copy Redacted JSON"
                icon={Icon.Clipboard}
                content={redactedPretty}
                shortcut={Keyboard.Shortcut.Common.Copy}
              />
            </>
          ) : (
            <>
              <Action.CopyToClipboard
                title="Copy Redacted JSON"
                icon={Icon.Clipboard}
                content={redactedPretty}
              />
              <Action.CopyToClipboard
                title="Copy Unredacted JSON (Concealed)"
                icon={Icon.Key}
                content={unredactedPretty}
                concealed
                shortcut={Keyboard.Shortcut.Common.Copy}
              />
            </>
          )}
          {isJwt && headerPretty ? (
            <Action.CopyToClipboard
              title="Copy Header JSON"
              icon={Icon.Code}
              content={headerPretty}
            />
          ) : null}
          <Action
            title={
              reveal ? "Hide Unredacted Claims" : "Reveal Unredacted Claims"
            }
            icon={reveal ? Icon.EyeDisabled : Icon.Eye}
            shortcut={{ modifiers: ["cmd", "shift"], key: "r" }}
            onAction={() => setReveal((v) => !v)}
          />
        </ActionPanel>
      }
    />
  );
}

export default function DecodeJwtCommand() {
  const [input, setInput] = useState("");
  const [reveal, setReveal] = useState(false);
  const [result, setResult] = useState<AuthResult | null>(null);
  const [inputError, setInputError] = useState<string | undefined>(undefined);
  const [installError, setInstallError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const reqIdRef = useRef(0);

  const cancelPending = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
    reqIdRef.current += 1;
  }, []);

  useEffect(() => cancelPending, [cancelPending]);

  const scheduleInspect = useCallback(
    (text: string, delayMs = 80) => {
      cancelPending();
      const trimmed = text.trim();
      if (!trimmed) {
        setResult(null);
        setInputError(undefined);
        setIsLoading(false);
        return;
      }

      const myReqId = reqIdRef.current;
      const exec = async () => {
        const controller = new AbortController();
        abortRef.current = controller;
        setIsLoading(true);
        try {
          const res = await evalOdt<AuthResult>(
            { tool: "auth", input: trimmed },
            controller.signal,
          );
          if (reqIdRef.current !== myReqId) return;
          setInstallError(null);
          if (!res.ok) {
            setResult(null);
            setInputError(
              res.status ||
                res.error ||
                "Not a valid JWT or HTTP Basic Authorization header.",
            );
            return;
          }
          setInputError(undefined);
          setResult(res);
        } catch (e) {
          if (isAbortErr(e) || reqIdRef.current !== myReqId) return;
          if (e instanceof OdtNotFoundError) {
            setInstallError(e.message);
          } else {
            setInputError(e instanceof Error ? e.message : String(e));
          }
          setResult(null);
        } finally {
          if (reqIdRef.current === myReqId) {
            setIsLoading(false);
          }
        }
      };

      if (delayMs === 0) {
        void exec();
      } else {
        timerRef.current = setTimeout(() => void exec(), delayMs);
      }
    },
    [cancelPending],
  );

  const handleInputChange = (next: string) => {
    setInput(next);
    scheduleInspect(next, 80);
  };

  const handlePasteClipboard = async () => {
    const clip = (await Clipboard.readText()) ?? "";
    if (!clip.trim()) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Clipboard is empty",
      });
      return;
    }
    setInput(clip);
    scheduleInspect(clip, 0);
  };

  const handleOpenInNativeApp = async () => {
    if (input.trim()) {
      await Clipboard.copy(input, { concealed: true });
      await openAppTool("jwt", true);
    } else {
      await openAppTool("jwt", false);
    }
  };

  if (installError) {
    return (
      <OdtInstallErrorDetail
        title="JWT & Auth Inspector"
        error={installError}
        onRetry={() => {
          setInstallError(null);
          if (input.trim()) scheduleInspect(input, 0);
        }}
      />
    );
  }

  const isJwt = (result?.scheme ?? "jwt").toLowerCase() === "jwt";
  const headerPretty = result ? prettyJson(result.left_json ?? "") : "";
  const redactedPretty = result ? prettyJson(result.redacted_json ?? "") : "";
  const unredactedPretty = result
    ? prettyJson(result.right_json ?? result.redacted_json ?? "")
    : "";
  const payloadSnippet = snippetPreview(
    reveal ? unredactedPretty : redactedPretty,
    10,
    600,
  );
  const hasInput = Boolean(input.trim());

  let alg = "";
  if (result?.left_json) {
    try {
      const hdr = JSON.parse(result.left_json) as { alg?: string };
      if (hdr.alg) alg = String(hdr.alg);
    } catch {
      // Ignore
    }
  }
  const algIsNone = alg.toLowerCase() === "none";
  const expiry =
    result && isJwt && result.has_exp && typeof result.exp_epoch === "number"
      ? formatRelativeExpiry(result.exp_epoch)
      : null;

  const statusText = isLoading
    ? "Inspecting token…"
    : inputError
      ? inputError
      : !result
        ? "Paste a JWT or Authorization: Bearer / Basic header above."
        : isJwt
          ? `JWT${alg ? ` (${algIsNone ? "⚠️ none — UNSIGNED" : alg})` : ""} · ${expiry ? `${expiry.label} (${expiry.isoDate})` : "No exp claim"}${payloadSnippet.truncated ? " · Press ⌘I for full view" : ""}`
          : "HTTP Basic credentials decoded offline";

  const copyUnredactedPrimary = reveal || !isJwt;

  return (
    <Form
      navigationTitle="JWT & Auth Inspector"
      isLoading={isLoading}
      actions={
        <ActionPanel>
          {result ? (
            <ActionPanel.Section title="Copy & Inspect">
              {copyUnredactedPrimary ? (
                <>
                  <Action.CopyToClipboard
                    title="Copy Unredacted JSON (Concealed)"
                    icon={Icon.Key}
                    content={unredactedPretty}
                    concealed
                  />
                  <Action.CopyToClipboard
                    title="Copy Redacted JSON"
                    icon={Icon.Clipboard}
                    content={redactedPretty}
                    shortcut={Keyboard.Shortcut.Common.Copy}
                  />
                </>
              ) : (
                <>
                  <Action.CopyToClipboard
                    title="Copy Redacted JSON"
                    icon={Icon.Clipboard}
                    content={redactedPretty}
                  />
                  <Action.CopyToClipboard
                    title="Copy Unredacted JSON (Concealed)"
                    icon={Icon.Key}
                    content={unredactedPretty}
                    concealed
                    shortcut={Keyboard.Shortcut.Common.Copy}
                  />
                </>
              )}
              <Action.Push
                title="Inspect Full Breakdown"
                icon={Icon.Eye}
                shortcut={{ modifiers: ["cmd"], key: "i" }}
                target={
                  <JwtBreakdownDetail result={result} initialReveal={reveal} />
                }
              />
              {isJwt && headerPretty ? (
                <Action.CopyToClipboard
                  title="Copy Header JSON"
                  icon={Icon.Code}
                  content={headerPretty}
                />
              ) : null}
              <Action
                title={
                  reveal ? "Hide Unredacted Claims" : "Reveal Unredacted Claims"
                }
                icon={reveal ? Icon.EyeDisabled : Icon.Eye}
                shortcut={{ modifiers: ["cmd", "shift"], key: "r" }}
                onAction={() => setReveal((v) => !v)}
              />
            </ActionPanel.Section>
          ) : hasInput ? (
            <ActionPanel.Section title="Retry">
              <Action
                title="Re-Evaluate Input"
                icon={Icon.ArrowClockwise}
                shortcut={Keyboard.Shortcut.Common.Refresh}
                onAction={() => scheduleInspect(input, 0)}
              />
            </ActionPanel.Section>
          ) : null}
          <ActionPanel.Section title="Input & App">
            <Action
              title="Paste from Clipboard"
              icon={Icon.Clipboard}
              shortcut={{ modifiers: ["cmd", "shift"], key: "v" }}
              onAction={() => void handlePasteClipboard()}
            />
            <Action
              title="Clear Input"
              icon={Icon.Trash}
              shortcut={Keyboard.Shortcut.Common.RemoveAll}
              onAction={() => handleInputChange("")}
            />
            <Action
              title={
                hasInput
                  ? "Open in Open Dev Tools (with Input)"
                  : "Open in Open Dev Tools"
              }
              icon={Icon.AppWindow}
              shortcut={Keyboard.Shortcut.Common.Open}
              onAction={() => void handleOpenInNativeApp()}
            />
          </ActionPanel.Section>
        </ActionPanel>
      }
    >
      <Form.TextArea
        id="input"
        title="Token or Header"
        placeholder="Paste a JWT (eyJ...) or Authorization: Bearer / Basic header…"
        value={input}
        error={inputError}
        onChange={handleInputChange}
        autoFocus
      />
      <Form.Checkbox
        id="reveal"
        label="Reveal unredacted claims / credentials in preview"
        value={reveal}
        onChange={setReveal}
      />
      <Form.Description title="Status" text={statusText} />
      {result && payloadSnippet.text ? (
        <Form.Description
          title={reveal ? "Payload (Unredacted)" : "Payload (Redacted)"}
          text={payloadSnippet.text}
        />
      ) : null}
      {result && isJwt && headerPretty ? (
        <Form.Description title="Header" text={headerPretty} />
      ) : null}
    </Form>
  );
}
