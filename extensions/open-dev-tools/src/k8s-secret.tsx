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

interface K8sResult {
  ok: boolean;
  error?: string;
  converted?: number;
  output?: string;
}

type ModeChoice = "auto" | "decode" | "encode";
type ResolvedMode = "decode" | "encode";
type ResolvedK8sResult = K8sResult & { resolvedMode: ResolvedMode };

function isAbortErr(e: unknown): boolean {
  if (!e || typeof e !== "object") return false;
  const err = e as { name?: string; code?: string };
  return err.name === "AbortError" || err.code === "ABORT_ERR";
}

function unquoteScalar(v: string): string {
  const s = v.replace(/\s+#.*$/, "").trim();
  if (
    s.length >= 2 &&
    ((s.startsWith('"') && s.endsWith('"')) ||
      (s.startsWith("'") && s.endsWith("'")))
  ) {
    return s.slice(1, -1);
  }
  return s;
}

function findUnquotedColon(line: string): number {
  let quote = "";
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (!quote) {
      if (ch === '"' || ch === "'") quote = ch;
      else if (ch === ":") return i;
    } else if (ch === quote) {
      quote = "";
    }
  }
  return -1;
}

function splitYamlDocs(yaml: string): string[] {
  return yaml.split(/^---\s*$/m);
}

function isBlockScalarHeader(afterColon: string): boolean {
  const v = afterColon.replace(/\s+#.*$/, "").trim();
  return /^[|>][+-]?\d*$/.test(v) || /^[|>]\d+[+-]?$/.test(v);
}

function parseKeyValue(content: string): { key: string; val: string } | null {
  const colonIdx = findUnquotedColon(content);
  if (colonIdx <= 0) return null;
  const rawKey = content.slice(0, colonIdx).trim();
  if (!rawKey) return null;
  return {
    key: unquoteScalar(rawKey),
    val: content.slice(colonIdx + 1),
  };
}

function minDocIndent(lines: string[]): number {
  let min = Number.POSITIVE_INFINITY;
  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const indent = rawLine.length - rawLine.trimStart().length;
    if (indent < min) min = indent;
  }
  return min === Number.POSITIVE_INFINITY ? 0 : min;
}

function docKind(doc: string): string {
  const lines = doc.split(/\r?\n/);
  const topIndent = minDocIndent(lines);
  let blockIndent: number | null = null;

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const indent = rawLine.length - rawLine.trimStart().length;
    if (blockIndent !== null) {
      if (indent > blockIndent) continue;
      blockIndent = null;
    }
    if (trimmed === "-" || /^-\s+/.test(trimmed)) continue;
    const kv = parseKeyValue(trimmed);
    if (!kv) continue;
    if (isBlockScalarHeader(kv.val)) {
      blockIndent = indent;
    }
    if (indent === topIndent && kv.key === "kind") {
      return unquoteScalar(kv.val).toLowerCase();
    }
  }
  return "";
}

function classifyMappingValue(
  afterColon: string,
): "empty" | "populated" | "block" {
  const inline = afterColon.replace(/\s+#.*$/, "").trim();
  if (!inline) return "block";
  if (inline === "{}" || inline === "null" || inline === "~") return "empty";
  if (inline.startsWith("{") && inline.endsWith("}")) {
    return inline.slice(1, -1).trim().length > 0 ? "populated" : "empty";
  }
  return "populated";
}

function detectMode(yaml: string): ResolvedMode {
  let foundAnyData = false;
  let foundAnyStringData = false;

  for (const doc of splitYamlDocs(yaml)) {
    const k = docKind(doc);
    if (k && k !== "secret" && k !== "list" && k !== "secretlist") continue;

    const lines = doc.split(/\r?\n/);
    const topIndent = minDocIndent(lines);

    if (k === "list" || k === "secretlist") {
      let inItems = false;
      let itemsIndent = topIndent;
      let inItem = false;
      let itemDashIndent = 0;
      let itemFieldIndent: number | null = null;
      let itemKind = "";
      let itemHasData = false;
      let itemHasStringData = false;
      let blockIndent: number | null = null;
      let pendingSection: {
        field: "data" | "stringData";
        indent: number;
      } | null = null;

      const recordItem = () => {
        pendingSection = null;
        if (!inItem) return;
        if (itemKind === "secret" || (!itemKind && k === "secretlist")) {
          if (itemHasData) foundAnyData = true;
          if (itemHasStringData) foundAnyStringData = true;
        }
      };

      const applyItemField = (
        key: string,
        val: string,
        fieldIndent: number,
      ): { field: "data" | "stringData"; indent: number } | null => {
        if (key === "kind") {
          itemKind = unquoteScalar(val).toLowerCase();
        } else if (key === "data" || key === "stringData") {
          const state = classifyMappingValue(val);
          if (state === "populated") {
            if (key === "data") itemHasData = true;
            else itemHasStringData = true;
          } else if (state === "block") {
            return { field: key, indent: fieldIndent };
          }
        }
        return null;
      };

      for (const rawLine of lines) {
        const trimmed = rawLine.trim();
        if (!trimmed || trimmed.startsWith("#")) continue;
        const indent = rawLine.length - rawLine.trimStart().length;
        if (blockIndent !== null) {
          if (indent > blockIndent) continue;
          blockIndent = null;
        }

        const isDashLine = trimmed === "-" || /^-\s+/.test(trimmed);

        if (!inItems) {
          if (!isDashLine) {
            const kv = parseKeyValue(trimmed);
            if (kv) {
              if (isBlockScalarHeader(kv.val)) blockIndent = indent;
              if (indent === topIndent && kv.key === "items") {
                inItems = true;
                itemsIndent = indent;
              }
            }
          }
          continue;
        }

        if (indent < itemsIndent || (indent === itemsIndent && !isDashLine)) {
          recordItem();
          inItems = false;
          inItem = false;
          continue;
        }

        if (isDashLine && (!inItem || indent <= itemDashIndent)) {
          recordItem();
          inItem = true;
          itemDashIndent = indent;
          itemFieldIndent = null;
          itemKind = "";
          itemHasData = false;
          itemHasStringData = false;

          const dashMatch = trimmed.match(/^(-\s+)(.+)$/);
          if (dashMatch) {
            itemFieldIndent = indent + dashMatch[1].length;
            const kv = parseKeyValue(dashMatch[2]);
            if (kv) {
              if (isBlockScalarHeader(kv.val)) blockIndent = itemFieldIndent;
              pendingSection = applyItemField(kv.key, kv.val, itemFieldIndent);
            }
          }
          continue;
        }

        if (inItem) {
          if (pendingSection !== null) {
            if (indent > pendingSection.indent) {
              if (pendingSection.field === "data") itemHasData = true;
              else itemHasStringData = true;
              pendingSection = null;
            } else {
              pendingSection = null;
            }
          }
          if (itemFieldIndent === null && indent > itemDashIndent) {
            itemFieldIndent = indent;
          }
          const kv = parseKeyValue(trimmed);
          if (kv) {
            if (isBlockScalarHeader(kv.val)) blockIndent = indent;
            if (itemFieldIndent !== null && indent === itemFieldIndent) {
              pendingSection = applyItemField(kv.key, kv.val, itemFieldIndent);
            }
          }
        }
      }

      recordItem();
      continue;
    }

    let blockIndent: number | null = null;
    let pendingSection: {
      field: "data" | "stringData";
      indent: number;
    } | null = null;

    for (const rawLine of lines) {
      const trimmed = rawLine.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const indent = rawLine.length - rawLine.trimStart().length;
      if (blockIndent !== null) {
        if (indent > blockIndent) continue;
        blockIndent = null;
      }
      if (pendingSection !== null) {
        if (indent > pendingSection.indent) {
          if (pendingSection.field === "data") foundAnyData = true;
          else foundAnyStringData = true;
          pendingSection = null;
        } else {
          pendingSection = null;
        }
      }
      if (trimmed === "-" || /^-\s+/.test(trimmed)) continue;
      const kv = parseKeyValue(trimmed);
      if (!kv) continue;
      if (isBlockScalarHeader(kv.val)) blockIndent = indent;
      if (
        indent === topIndent &&
        (kv.key === "data" || kv.key === "stringData")
      ) {
        const state = classifyMappingValue(kv.val);
        if (state === "populated") {
          if (kv.key === "data") foundAnyData = true;
          else foundAnyStringData = true;
        } else if (state === "block") {
          pendingSection = { field: kv.key, indent };
        }
      }
    }
  }

  if (foundAnyData) return "decode";
  if (foundAnyStringData) return "encode";
  return "decode";
}

function extractYamlMeta(yaml: string): {
  name: string;
  namespace: string;
  type: string;
} {
  const docs = splitYamlDocs(yaml);
  const targetDoc =
    docs.find((d) => docKind(d) === "secret") ?? docs[0] ?? yaml;
  let name = "";
  let namespace = "";
  let type = "";
  let inMetadata = false;
  let metadataIndent = 0;
  let childIndent: number | null = null;

  for (const rawLine of targetDoc.split(/\r?\n/)) {
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const indent = rawLine.length - rawLine.trimStart().length;
    const clean = trimmed.replace(/^-\s+/, "");

    if (clean === "metadata:") {
      inMetadata = true;
      metadataIndent = indent;
      childIndent = null;
      continue;
    }
    if (inMetadata && indent <= metadataIndent) {
      inMetadata = false;
      childIndent = null;
    }
    if (inMetadata) {
      if (childIndent === null) childIndent = indent;
      if (indent === childIndent) {
        if (clean.startsWith("name:") && !name)
          name = unquoteScalar(clean.slice(5));
        else if (clean.startsWith("namespace:") && !namespace)
          namespace = unquoteScalar(clean.slice(10));
      }
    } else if (clean.startsWith("type:") && !type) {
      type = unquoteScalar(clean.slice(5));
    }
  }
  return { name, namespace, type };
}

export function maskSecretYamlValues(yaml: string): string {
  const lines = yaml.split(/\r?\n/);
  let currentKind = "";
  let inSecretSection = false;
  let sectionIndent = 0;
  let keyIndent: number | null = null;
  let inBlockScalar = false;
  let blockKeyIndent = 0;

  return lines
    .map((line) => {
      const trimmed = line.trim();
      const indent = line.length - line.trimStart().length;

      if (trimmed === "---") {
        currentKind = "";
        inSecretSection = false;
        keyIndent = null;
        inBlockScalar = false;
        return line;
      }

      // Inside an active YAML block scalar: mask EVERY non-empty indented line (including '#' comments and literal 'data:')
      if (inBlockScalar) {
        if (trimmed && indent <= blockKeyIndent) {
          inBlockScalar = false;
        } else {
          return trimmed ? `${" ".repeat(indent)}••••••••` : line;
        }
      }

      const strippedItem = trimmed.startsWith("- ")
        ? trimmed.slice(2).trim()
        : trimmed;
      const cleanNoComment = strippedItem.replace(/\s+#.*$/, "").trim();

      if (cleanNoComment.startsWith("kind:")) {
        currentKind = unquoteScalar(cleanNoComment.slice(5)).toLowerCase();
      }

      const isSecretDoc =
        !currentKind || currentKind === "secret" || currentKind === "list";

      if (
        isSecretDoc &&
        (cleanNoComment === "data:" || cleanNoComment === "stringData:")
      ) {
        inSecretSection = true;
        sectionIndent = indent;
        keyIndent = null;
        return line;
      }

      // Inline flow mapping: data: { A: secret } or stringData: { A: secret }
      if (
        isSecretDoc &&
        (cleanNoComment.startsWith("data:") ||
          cleanNoComment.startsWith("stringData:"))
      ) {
        const colonIdx = findUnquotedColon(line);
        if (colonIdx !== -1) {
          const rhs = line.slice(colonIdx + 1).trim();
          if (rhs.startsWith("{")) {
            inSecretSection = false;
            keyIndent = null;
            return `${line.slice(0, colonIdx + 1)} { •••••••• }`;
          }
        }
      }

      if (
        inSecretSection &&
        trimmed &&
        !trimmed.startsWith("#") &&
        indent <= sectionIndent
      ) {
        inSecretSection = false;
        keyIndent = null;
      }

      if (
        inSecretSection &&
        indent > sectionIndent &&
        trimmed &&
        !trimmed.startsWith("#")
      ) {
        if (keyIndent === null) keyIndent = indent;
        if (indent > keyIndent) {
          return `${" ".repeat(indent)}••••••••`;
        }
        const colonIdx = findUnquotedColon(line);
        if (colonIdx !== -1) {
          const valPart = line
            .slice(colonIdx + 1)
            .replace(/\s+#.*$/, "")
            .trim();
          if (/^[|>][+-]?\d*$/.test(valPart)) {
            inBlockScalar = true;
            blockKeyIndent = indent;
            return line;
          }
          return `${line.slice(0, colonIdx)}: "••••••••"`;
        }
        return `${" ".repeat(indent)}••••••••`;
      }

      return line;
    })
    .join("\n");
}

function K8sBreakdownDetail({
  result,
  rawInput,
  initialReveal,
}: {
  result: ResolvedK8sResult;
  rawInput: string;
  initialReveal: boolean;
}) {
  const [reveal, setReveal] = useState(initialReveal);
  const resolvedMode = result.resolvedMode;
  const fullOutput = result.output ?? "";
  const isMasked = resolvedMode === "decode" && !reveal;
  const preview = truncatePreview(
    isMasked ? maskSecretYamlValues(fullOutput) : fullOutput,
  );
  const meta = extractYamlMeta(rawInput || fullOutput);
  const convertedCount = result.converted ?? 0;

  return (
    <Detail
      navigationTitle={`K8s Secret · ${resolvedMode === "decode" ? "Decode" : "Encode"}`}
      markdown={[
        `## K8s Secret: ${resolvedMode === "decode" ? "Decoded (`data` → `stringData`)" : "Encoded (`stringData` → `data`)"}`,
        isMasked
          ? "_Secret values are masked on screen. Copy uses the full decoded YAML, or press `⌘⇧R` to reveal._"
          : "",
        "",
        codeBlock(preview.text, "yaml"),
      ]
        .filter((p, idx) => idx === 2 || Boolean(p))
        .join("\n")}
      metadata={
        <Detail.Metadata>
          <Detail.Metadata.TagList title="Mode">
            <Detail.Metadata.TagList.Item
              text={
                resolvedMode === "decode"
                  ? "Decode (data → stringData)"
                  : "Encode (stringData → data)"
              }
              color={resolvedMode === "decode" ? Color.Blue : Color.Purple}
            />
          </Detail.Metadata.TagList>
          <Detail.Metadata.TagList title="Converted">
            <Detail.Metadata.TagList.Item
              text={`${convertedCount} key${convertedCount === 1 ? "" : "s"}`}
              color={Color.Green}
            />
          </Detail.Metadata.TagList>
          <Detail.Metadata.Separator />
          <Detail.Metadata.Label title="Secret Name" text={meta.name || "-"} />
          <Detail.Metadata.Label
            title="Namespace"
            text={meta.namespace || "default"}
          />
          <Detail.Metadata.Label title="Type" text={meta.type || "Opaque"} />
        </Detail.Metadata>
      }
      actions={
        <ActionPanel>
          <Action.CopyToClipboard
            title="Copy YAML (Concealed)"
            icon={Icon.Clipboard}
            content={fullOutput}
            concealed
          />
          {resolvedMode === "decode" ? (
            <Action
              title={reveal ? "Mask Secret Values" : "Reveal Plaintext Values"}
              icon={reveal ? Icon.EyeDisabled : Icon.Eye}
              shortcut={{ modifiers: ["cmd", "shift"], key: "r" }}
              onAction={() => setReveal((v) => !v)}
            />
          ) : null}
        </ActionPanel>
      }
    />
  );
}

export default function K8sSecretCommand() {
  const [input, setInput] = useState("");
  const [modeChoice, setModeChoice] = useState<ModeChoice>("auto");
  const [reveal, setReveal] = useState(false);
  const [result, setResult] = useState<ResolvedK8sResult | null>(null);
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

  const scheduleTransform = useCallback(
    (text: string, choice: ModeChoice, delayMs = 80) => {
      cancelPending();
      if (!text.trim()) {
        setResult(null);
        setInputError(undefined);
        setIsLoading(false);
        return;
      }

      const effective: ResolvedMode =
        choice === "auto" ? detectMode(text) : choice;
      const myReqId = reqIdRef.current;

      const exec = async () => {
        const controller = new AbortController();
        abortRef.current = controller;
        setIsLoading(true);
        try {
          const res = await evalOdt<K8sResult>(
            { tool: "k8s", action: effective, input: text },
            controller.signal,
          );
          if (reqIdRef.current !== myReqId) return;
          setInstallError(null);
          if (!res.ok) {
            setResult(null);
            setInputError(
              res.error || "Not a valid Kubernetes Secret YAML manifest.",
            );
            return;
          }
          setInputError(undefined);
          // Store resolvedMode atomically with result so mode switches never flash unmasked secrets
          setResult({ ...res, resolvedMode: effective });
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
    scheduleTransform(next, modeChoice, 80);
  };

  const handleModeChange = (nextMode: ModeChoice) => {
    setModeChoice(nextMode);
    scheduleTransform(input, nextMode, 0);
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
    scheduleTransform(clip, modeChoice, 0);
  };

  const handleOpenInNativeApp = async () => {
    const activeMode =
      result?.resolvedMode ??
      (modeChoice === "auto" ? detectMode(input) : modeChoice);
    if (input.trim()) {
      await Clipboard.copy(input, { concealed: true });
      await openAppTool("k8s", true, activeMode);
    } else {
      await openAppTool("k8s", false, activeMode);
    }
  };

  if (installError) {
    return (
      <OdtInstallErrorDetail
        title="Kubernetes Secret Codec"
        error={installError}
        onRetry={() => {
          setInstallError(null);
          if (input.trim()) scheduleTransform(input, modeChoice, 0);
        }}
      />
    );
  }

  const resolvedMode: ResolvedMode =
    result?.resolvedMode ?? (modeChoice === "encode" ? "encode" : "decode");
  const fullOutput = result?.output ?? "";
  const isMasked = result?.resolvedMode === "decode" && !reveal;
  const previewSource = isMasked
    ? maskSecretYamlValues(fullOutput)
    : fullOutput;
  const snippet = snippetPreview(previewSource, 10, 600);
  const convertedCount = result?.converted ?? 0;
  const hasInput = Boolean(input.trim());

  const statusText = isLoading
    ? "Transforming Secret YAML…"
    : inputError
      ? inputError
      : !result
        ? "Paste a Kubernetes kind: Secret YAML manifest above."
        : `${result.resolvedMode === "decode" ? "Decoded" : "Encoded"} ${convertedCount} key${convertedCount === 1 ? "" : "s"} (${result.resolvedMode === "decode" ? "data → stringData" : "stringData → data"})${snippet.truncated ? " · Press ⌘I for full monospace view" : ""}`;

  return (
    <Form
      isLoading={isLoading}
      actions={
        <ActionPanel>
          {result ? (
            <ActionPanel.Section title="Copy & Inspect">
              <Action.CopyToClipboard
                title="Copy YAML (Concealed)"
                icon={Icon.Clipboard}
                content={fullOutput}
                concealed
              />
              <Action.Push
                title="Inspect Full Output"
                icon={Icon.Eye}
                shortcut={{ modifiers: ["cmd"], key: "i" }}
                target={
                  <K8sBreakdownDetail
                    result={result}
                    rawInput={input}
                    initialReveal={reveal}
                  />
                }
              />
              {result.resolvedMode === "decode" ? (
                <Action
                  title={
                    reveal ? "Mask Secret Values" : "Reveal Plaintext Values"
                  }
                  icon={reveal ? Icon.EyeDisabled : Icon.Eye}
                  shortcut={{ modifiers: ["cmd", "shift"], key: "r" }}
                  onAction={() => setReveal((v) => !v)}
                />
              ) : null}
            </ActionPanel.Section>
          ) : hasInput ? (
            <ActionPanel.Section title="Retry">
              <Action
                title="Re-Evaluate Input"
                icon={Icon.ArrowClockwise}
                shortcut={Keyboard.Shortcut.Common.Refresh}
                onAction={() => scheduleTransform(input, modeChoice, 0)}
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
        title="Secret YAML"
        placeholder={
          "apiVersion: v1\nkind: Secret\nmetadata:\n  name: app-creds\ndata:\n  TOKEN: c2VjcmV0"
        }
        value={input}
        error={inputError}
        onChange={handleInputChange}
        autoFocus
      />
      <Form.Dropdown
        id="mode"
        title="Mode"
        value={modeChoice}
        onChange={(v) => handleModeChange(v as ModeChoice)}
      >
        <Form.Dropdown.Item
          value="auto"
          title="Auto (Detect data vs stringData)"
        />
        <Form.Dropdown.Item value="decode" title="Decode (data → stringData)" />
        <Form.Dropdown.Item value="encode" title="Encode (stringData → data)" />
      </Form.Dropdown>
      {resolvedMode === "decode" ? (
        <Form.Checkbox
          id="reveal"
          label="Reveal decoded secret values in preview"
          value={reveal}
          onChange={setReveal}
        />
      ) : null}
      <Form.Description title="Status" text={statusText} />
      {result && snippet.text ? (
        <Form.Description
          title={isMasked ? "Output Preview (Masked)" : "Output Preview"}
          text={snippet.text}
        />
      ) : null}
    </Form>
  );
}
