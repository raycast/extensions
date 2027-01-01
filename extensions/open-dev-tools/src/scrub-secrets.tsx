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
  OdtNotFoundError,
  snippetPreview,
  truncatePreview,
} from "./lib/odt";
import { openAppTool } from "./lib/open-app";

interface ScrubFinding {
  kind: string;
  token: string;
  rule?: string;
}

interface ScrubResult {
  ok: boolean;
  error?: string;
  scrubbed?: string;
  findings?: ScrubFinding[];
}

function isAbortErr(e: unknown): boolean {
  if (!e || typeof e !== "object") return false;
  const err = e as { name?: string; code?: string };
  return err.name === "AbortError" || err.code === "ABORT_ERR";
}

function ScrubBreakdownDetail({ result }: { result: ScrubResult }) {
  const findings = result.findings ?? [];
  const count = findings.length;
  const fullScrubbed = result.scrubbed ?? "";
  const preview = truncatePreview(fullScrubbed);

  const countsByKind = new Map<string, number>();
  for (const f of findings) {
    countsByKind.set(f.kind, (countsByKind.get(f.kind) ?? 0) + 1);
  }

  const markdownParts = [
    count > 0
      ? `## Secret Scrubber — ${count} Secret${count === 1 ? "" : "s"} Redacted`
      : "## Secret Scrubber — No Known Secrets Detected",
    count === 0
      ? "_No known secret patterns were matched. Verify manually before sharing sensitive logs._"
      : "",
    preview.truncated
      ? `_Preview truncated (showing first 20,000 chars of ${preview.totalKB} KB) — Copy and Paste actions use the full scrubbed text._`
      : "",
    "",
    codeBlock(preview.text, "text"),
  ].filter((p, idx) => idx === 3 || Boolean(p));

  const visibleTokens = findings.slice(0, 12);
  const extraCount = Math.max(0, findings.length - visibleTokens.length);

  return (
    <Detail
      navigationTitle={`Secret Scrubber · ${count} Redacted`}
      markdown={markdownParts.join("\n")}
      metadata={
        <Detail.Metadata>
          <Detail.Metadata.TagList title="Status">
            <Detail.Metadata.TagList.Item
              text={
                count > 0
                  ? `${count} Secret${count === 1 ? "" : "s"} Redacted`
                  : "0 Known Secrets"
              }
              color={count > 0 ? Color.Orange : Color.Green}
            />
          </Detail.Metadata.TagList>
          <Detail.Metadata.Label title="Size" text={`${preview.totalKB} KB`} />
          {countsByKind.size > 0 ? <Detail.Metadata.Separator /> : null}
          {Array.from(countsByKind.entries()).map(([kind, n]) => (
            <Detail.Metadata.Label key={kind} title={kind} text={`×${n}`} />
          ))}
          {visibleTokens.length > 0 ? (
            <>
              <Detail.Metadata.Separator />
              <Detail.Metadata.TagList title="Placeholders">
                {visibleTokens.map((f) => (
                  <Detail.Metadata.TagList.Item
                    key={f.token}
                    text={f.token}
                    color={Color.Red}
                  />
                ))}
                {extraCount > 0 ? (
                  <Detail.Metadata.TagList.Item
                    text={`+${extraCount} more`}
                    color={Color.SecondaryText}
                  />
                ) : null}
              </Detail.Metadata.TagList>
            </>
          ) : null}
        </Detail.Metadata>
      }
      actions={
        <ActionPanel>
          <Action.CopyToClipboard
            title="Copy Scrubbed Text"
            icon={Icon.Clipboard}
            content={fullScrubbed}
          />
          <Action.Paste
            title="Paste Scrubbed Text"
            icon={Icon.Document}
            content={fullScrubbed}
            shortcut={{ modifiers: ["cmd", "shift"], key: "return" }}
          />
        </ActionPanel>
      }
    />
  );
}

export default function ScrubSecretsCommand() {
  const [input, setInput] = useState("");
  const [result, setResult] = useState<ScrubResult | null>(null);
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

  const scheduleScrub = useCallback(
    (text: string, delayMs = 80) => {
      cancelPending();
      if (!text.trim()) {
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
          const res = await evalOdt<ScrubResult>(
            { tool: "scrub", input: text },
            controller.signal,
          );
          if (reqIdRef.current !== myReqId) return;
          setInstallError(null);
          if (!res.ok) {
            setInputError(res.error || "Scrub failed.");
            setResult(null);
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
    scheduleScrub(next, 80);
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
    scheduleScrub(clip, 0);
  };

  const handleOpenInNativeApp = async () => {
    if (input.trim()) {
      await Clipboard.copy(input, { concealed: true });
      await openAppTool("scrub", true);
    } else {
      await openAppTool("scrub", false);
    }
  };

  if (installError) {
    return (
      <OdtInstallErrorDetail
        title="Secret Scrubber"
        error={installError}
        onRetry={() => {
          setInstallError(null);
          if (input.trim()) scheduleScrub(input, 0);
        }}
      />
    );
  }

  const findings = result?.findings ?? [];
  const count = findings.length;
  const fullScrubbed = result?.scrubbed ?? "";
  const snippet = snippetPreview(fullScrubbed, 10, 600);
  const hasInput = Boolean(input.trim());

  const countsByKind = new Map<string, number>();
  for (const f of findings) {
    countsByKind.set(f.kind, (countsByKind.get(f.kind) ?? 0) + 1);
  }
  const kindSummary = Array.from(countsByKind.entries())
    .map(([k, n]) => `${k} ×${n}`)
    .join(", ");

  const statusText = isLoading
    ? "Scanning for secrets…"
    : inputError
      ? inputError
      : !result
        ? "Paste logs, curl commands, stack traces, or configs above."
        : count > 0
          ? `${count} secret${count === 1 ? "" : "s"} redacted (${kindSummary})${snippet.truncated ? " · Press ⌘I for full view" : ""}`
          : `No known secrets detected — verify manually before sharing.${snippet.truncated ? " Press ⌘I for full view." : ""}`;

  return (
    <Form
      navigationTitle="Secret Scrubber"
      isLoading={isLoading}
      actions={
        <ActionPanel>
          {result ? (
            <ActionPanel.Section title="Copy & Paste">
              <Action.CopyToClipboard
                title="Copy Scrubbed Text"
                icon={Icon.Clipboard}
                content={fullScrubbed}
              />
              <Action.Paste
                title="Paste Scrubbed Text"
                icon={Icon.Document}
                content={fullScrubbed}
                shortcut={{ modifiers: ["cmd", "shift"], key: "return" }}
              />
              <Action.Push
                title="Inspect Full Preview"
                icon={Icon.Eye}
                shortcut={{ modifiers: ["cmd"], key: "i" }}
                target={<ScrubBreakdownDetail result={result} />}
              />
            </ActionPanel.Section>
          ) : hasInput ? (
            <ActionPanel.Section title="Retry">
              <Action
                title="Re-Evaluate Input"
                icon={Icon.ArrowClockwise}
                shortcut={Keyboard.Shortcut.Common.Refresh}
                onAction={() => scheduleScrub(input, 0)}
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
        title="Input Text"
        placeholder="Paste logs, curl commands, stack traces, or configs to redact secrets…"
        value={input}
        error={inputError}
        onChange={handleInputChange}
        autoFocus
      />
      <Form.Description title="Status" text={statusText} />
      {result && snippet.text ? (
        <Form.Description title="Redacted Output" text={snippet.text} />
      ) : null}
    </Form>
  );
}
