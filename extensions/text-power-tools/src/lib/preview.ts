import { formatInlineChangeHighlight } from "./diff";
import { runDefinition } from "./execute";
import { OutputSizeEstimate, estimateCommandOutputSize } from "./outputEstimate";
import { resolveEffectiveParams } from "./stickyParams";
import { getInputStats, getSafeFence } from "./text";
import { CommandDefinition, DuplicateKeyOccurrence, ExecutionResult, TransformSettings } from "./types";

const DEFAULT_MAX_PREVIEW_INPUT_CHARS = 2000;
const DEFAULT_MAX_PREVIEW_OUTPUT_CHARS = 600;
const MAX_PARAM_VALUE_CHARS = 24;
const MAX_INLINE_HIGHLIGHT_CHARS = 240;

export const BIDI_CONTROL_REGEX = /[\u200E\u200F\u202A-\u202E\u2066-\u2069]/;

export function hasBidiControls(text: string): boolean {
  return BIDI_CONTROL_REGEX.test(text);
}

function formatEstimatedBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KiB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MiB`;
}

export function getSmartSampleInput(command: CommandDefinition, primaryValue: string, secondaryValue?: string): string {
  const idLower = command.id.toLowerCase();
  const optLower = primaryValue.toLowerCase();
  const secLower = (secondaryValue ?? "").toLowerCase();

  if (idLower.includes("color")) {
    return "#3b82f6";
  }
  if (idLower.includes("humanize")) {
    if (optLower === "cron") {
      return "*/15 9-17 * * 1-5";
    }
    if (optLower === "duration" || optLower === "durationshort") {
      return "188700000ms";
    }
    if (
      optLower === "numbershort" ||
      optLower === "numberlong" ||
      optLower === "ordinal" ||
      optLower === "numberwords"
    ) {
      return "1234567";
    }
    if (optLower === "list") {
      return "apples\nbananas\ncherries";
    }
    return "183174713 bytes";
  }
  if (idLower.includes("relativetime")) {
    return "1 hour ago";
  }
  if (idLower.includes("convertdatetime") || idLower.includes("date")) {
    return "2026-12-27";
  }
  if (idLower.includes("jsontransform")) {
    if (optLower === "unflatten") {
      return '{"a.b":1,"a.c":2}';
    }
    if (optLower === "csvtojson") {
      return "name,age\nAlice,30\nBob,25";
    }
    if (optLower === "jsontocsv") {
      return '[{"name":"Alice","age":30},{"name":"Bob","age":25}]';
    }
    return '{"b":2,"a":{"d":4,"c":3}}';
  }
  if (idLower.includes("jsonyaml")) {
    if (optLower.includes("yamltojson")) {
      return "name: Alice\nage: 30";
    }
    return '{"b":2,"a":1}';
  }
  if (idLower.includes("sortjson")) {
    return '{"b":2,"a":1}';
  }
  if (idLower.includes("prettify")) {
    const lang = secLower || optLower;
    if (lang.includes("css")) {
      return "body { color: #3b82f6; margin: 0; }";
    }
    if (lang.includes("xml")) {
      return '<root><item id="1">Hello</item></root>';
    }
    if (lang.includes("html")) {
      return "<div><span>Hello</span></div>";
    }
    if (lang.includes("sql")) {
      return "SELECT id, name FROM users WHERE active = 1;";
    }
    if (lang.includes("javascript") || lang === "js") {
      return "const greet = (name) => { return 'hi ' + name; };";
    }
    return '{"b":2,"a":1}';
  }
  if (idLower.includes("markdown")) {
    if (optLower === "htmltomd") {
      return "<h1>Hello</h1><p><strong>Bold</strong> <em>world</em></p>";
    }
    if (optLower === "extractlinks") {
      return "[Raycast](https://raycast.com) and https://example.com";
    }
    if (optLower === "extractcodeblocks") {
      return "```js\nconsole.log('hi');\n```";
    }
    return "**Hello** _world_";
  }
  if (idLower.includes("base") || idLower.includes("numberbase")) {
    return "255";
  }
  if (idLower.includes("extract")) {
    return "Contact hello@example.com or visit https://example.com";
  }
  if (idLower.includes("sortlines")) {
    return "banana\napple\ncherry";
  }
  if (idLower.includes("deduplicate")) {
    return "apple\nbanana\napple\ncherry";
  }
  if (idLower.includes("countstats")) {
    return "hello world\nsecond line";
  }
  if (idLower.includes("trimlines") || idLower.includes("cleanwhitespace")) {
    return "  hello world  \n\n  foo  ";
  }
  if (idLower.includes("sanitize")) {
    return "Café — <b>hello</b>\u001b[31m!\u001b[0m";
  }
  if (idLower.includes("commaize")) {
    return "1234567.89";
  }
  if (idLower.includes("togglequotes")) {
    return '"hello world"';
  }
  if (idLower.includes("unicodeescape")) {
    return "Café world";
  }
  if (idLower.includes("htmlxmlentities") || idLower.includes("htmlentities")) {
    return '<div>Hello & "world"</div>';
  }
  if (idLower.includes("urlencode")) {
    return "hello world?a=1&b=2";
  }
  if (idLower.includes("jsonescape")) {
    return 'line 1\n"quoted"';
  }
  if (idLower.includes("escapequotes")) {
    return 'It\'s a "test"';
  }
  if (idLower.includes("lineendings")) {
    return "line 1\nline 2\nline 3";
  }
  if (idLower.includes("inspecttext")) {
    return "Hello\u200bworld\u00a0“smart”";
  }
  if (idLower.includes("parseurl")) {
    return "https://example.com/search?q=raycast&utm_source=twitter&utm_campaign=launch#top";
  }
  if (idLower.includes("linestolist")) {
    return "alpha\nbeta\ngamma";
  }
  if (idLower.includes("jwt")) {
    return "eyJhbGciOiJub25lIiwidHlwIjoiSldUIn0.eyJzdWIiOiIxMjM0NSIsIm5hbWUiOiJBbGljZSIsImlhdCI6MTcwMDAwMDAwMH0.";
  }
  if (idLower.includes("indentation")) {
    return "function demo() {\n  const x = 1;\n    return x;\n}";
  }
  return "hello world";
}

export function formatLineCharStats(text: string): string {
  if (text.length === 0) {
    return "Empty";
  }
  const { lines, chars } = getInputStats(text);
  return `${lines.toLocaleString("en-US")} ${lines === 1 ? "line" : "lines"} · ${chars.toLocaleString("en-US")} ${chars === 1 ? "char" : "chars"}`;
}

export function formatParamSummary(command: CommandDefinition, params: Record<string, string>): string {
  const parts: string[] = [];
  for (const p of command.parameters ?? []) {
    if (p.persist === false) {
      continue;
    }
    const val = params[p.name];
    if (val === undefined || val === "") {
      continue;
    }
    if (p.type === "select" && p.options) {
      const opt = p.options.find((o) => o.value === val);
      parts.push(`${p.label}: \`${opt?.title ?? val}\``);
    } else {
      const singleLine = val.replace(/\r?\n/g, "↵");
      const clipped =
        singleLine.length > MAX_PARAM_VALUE_CHARS ? `${singleLine.slice(0, MAX_PARAM_VALUE_CHARS)}…` : singleLine;
      parts.push(`${p.label}: \`${clipped}\``);
    }
  }
  return parts.join(", ");
}

export interface CommandPreviewOptions {
  command: CommandDefinition;
  input: string;
  clipboard: string;
  inputSourceLabel: string;
  savedParams?: Record<string, string>;
  settings: TransformSettings;
  secondInputRequired?: boolean;
  maxPreviewInputChars?: number;
  maxPreviewOutputChars?: number;
}

export interface CommandPreviewResult {
  result?: ExecutionResult;
  markdown: string;
  canQuickRun: boolean;
  resolvedParams: Record<string, string>;
  usedSample: boolean;
  requiresManualConfirmation?: boolean;
  confirmationReason?: string;
  duplicateKeys?: DuplicateKeyOccurrence[];
  approximateDiff?: boolean;
  shownLines?: number;
  totalLines?: number;
  shownChars?: number;
  totalChars?: number;
  coverageLabel?: string;
  outputEstimate?: OutputSizeEstimate;
  cacheKey: string;
}

export function buildPreviewCacheKey(
  options: Pick<
    CommandPreviewOptions,
    | "command"
    | "input"
    | "clipboard"
    | "savedParams"
    | "settings"
    | "secondInputRequired"
    | "maxPreviewInputChars"
    | "maxPreviewOutputChars"
  >,
): string {
  const {
    command,
    input,
    clipboard,
    savedParams,
    settings,
    secondInputRequired,
    maxPreviewInputChars = DEFAULT_MAX_PREVIEW_INPUT_CHARS,
    maxPreviewOutputChars = DEFAULT_MAX_PREVIEW_OUTPUT_CHARS,
  } = options;
  const { params: resolvedParams } = resolveEffectiveParams(command, savedParams);
  const sortedParams = Object.keys(resolvedParams)
    .sort()
    .map((key) => [key, resolvedParams[key]]);
  return JSON.stringify([
    command.id,
    command.kind,
    input,
    clipboard,
    sortedParams,
    settings,
    Boolean(secondInputRequired),
    maxPreviewInputChars,
    maxPreviewOutputChars,
  ]);
}

export function buildCommandPreview(options: CommandPreviewOptions): CommandPreviewResult {
  const {
    command,
    input,
    clipboard,
    inputSourceLabel,
    savedParams,
    settings,
    maxPreviewInputChars = DEFAULT_MAX_PREVIEW_INPUT_CHARS,
    maxPreviewOutputChars = DEFAULT_MAX_PREVIEW_OUTPUT_CHARS,
  } = options;

  const lines: string[] = [`### ${command.title}`, `\`${command.id}\``];

  if (command.kind === "transform") {
    lines.push(`**Input:** ${inputSourceLabel} (${formatLineCharStats(input)})`);
  }

  const cacheKey = buildPreviewCacheKey(options);

  if (command.kind !== "transform" && command.kind !== "generate") {
    const defs = command.parameters ?? [];
    if (defs.length > 0) {
      lines.push(`**Parameters:** ${defs.map((p) => `\`${p.label}\``).join(", ")}`);
    } else {
      lines.push("**Parameters:** None (runs immediately)");
    }
    return {
      markdown: lines.join("\n\n"),
      canQuickRun: false,
      resolvedParams: {},
      usedSample: false,
      cacheKey,
    };
  }

  const hasParams = (command.parameters?.length ?? 0) > 0;
  const { params: resolvedParams, usedSaved, missingRequired } = resolveEffectiveParams(command, savedParams);

  if (options.secondInputRequired) {
    lines.push(
      "**Second input required:** Clipboard is also the first input. Choose a text slot or enter a second input in the form before comparing.",
    );
    return {
      markdown: lines.join("\n\n"),
      canQuickRun: false,
      resolvedParams,
      usedSample: false,
      cacheKey,
    };
  }

  if (!hasParams) {
    lines.push("**Parameters:** None (runs immediately)");
  } else {
    const paramSummary = formatParamSummary(command, resolvedParams);
    const paramMode = usedSaved ? "last used" : "defaults";
    lines.push(`**Parameters (${paramMode}):** ${paramSummary || "None set"}`);
  }

  if (missingRequired.length > 0) {
    lines.push(`**Needs parameters:** ${missingRequired.join(", ")} — press Enter to configure.`);
    if (command.kind === "transform") {
      const inputPreview = input.length > 400 ? `${input.slice(0, 400)}…` : input;
      const fence = getSafeFence(inputPreview);
      lines.push(`**Current Input:**\n${fence}text\n${inputPreview || "(empty)"}\n${fence}`);
    }
    return {
      markdown: lines.join("\n\n"),
      canQuickRun: false,
      resolvedParams,
      usedSample: false,
      cacheKey,
    };
  }

  const isSample = command.kind === "transform" && input === "";
  const selectParams = (command.parameters ?? []).filter((p) => p.type === "select" && (p.options?.length ?? 0) > 0);
  const primaryVal = selectParams[0] ? (resolvedParams[selectParams[0].name] ?? "") : "";
  const secondaryVal = selectParams[1] ? (resolvedParams[selectParams[1].name] ?? "") : undefined;
  const sampleText = isSample ? getSmartSampleInput(command, primaryVal, secondaryVal) : "";
  const baseInput = isSample ? sampleText : input;
  const isTruncated = command.kind === "transform" && baseInput.length > maxPreviewInputChars;
  const previewInput = isTruncated ? baseInput.slice(0, maxPreviewInputChars) : baseInput;
  const outputEstimate = estimateCommandOutputSize(command, input, resolvedParams) ?? undefined;

  if (outputEstimate) {
    const prefix = outputEstimate.exact ? "" : "~";
    lines.push(
      `**Estimated Output:** ${prefix}${formatEstimatedBytes(outputEstimate.bytes)} · ${outputEstimate.lines.toLocaleString("en-US")} ${outputEstimate.lines === 1 ? "line" : "lines"}`,
    );
    if (outputEstimate.warning) {
      lines.push(`> **Output Estimate:** ${outputEstimate.warning}`);
    }
  }

  try {
    const res = runDefinition(command, {
      input: previewInput,
      clipboard,
      params: resolvedParams,
      settings,
    });
    const isOutputTruncated = res.output.length > maxPreviewOutputChars;
    const shownOutput = isOutputTruncated ? res.output.slice(0, maxPreviewOutputChars) : res.output;
    const outPreview = isOutputTruncated ? `${shownOutput}…` : shownOutput;
    const fence = getSafeFence(outPreview);
    const notes: string[] = [];

    let shownLines: number | undefined;
    let totalLines: number | undefined;
    let shownChars: number | undefined;
    let totalChars: number | undefined;
    let coverageLabel: string | undefined;

    if (!isSample && (isTruncated || isOutputTruncated)) {
      if (isOutputTruncated) {
        const shownStats = getInputStats(shownOutput);
        const totalStats = getInputStats(res.output);
        shownLines = shownStats.lines;
        totalLines = totalStats.lines;
        shownChars = shownStats.chars;
        totalChars = totalStats.chars;
      } else {
        const shownStats = getInputStats(previewInput);
        const totalStats = getInputStats(baseInput);
        shownLines = shownStats.lines;
        totalLines = totalStats.lines;
        shownChars = shownStats.chars;
        totalChars = totalStats.chars;
      }
      coverageLabel =
        shownLines < totalLines
          ? `Showing ${shownLines.toLocaleString("en-US")} of ${totalLines.toLocaleString("en-US")} lines`
          : `Showing ${shownChars.toLocaleString("en-US")} of ${totalChars.toLocaleString("en-US")} chars`;
      notes.push(`_${coverageLabel}_`);
    }

    if (isSample) {
      const sampleFence = getSafeFence(sampleText);
      lines.push(`**Sample input:**\n${sampleFence}text\n${sampleText}\n${sampleFence}`);
    }
    if (res.requiresManualConfirmation) {
      lines.push(
        `> **Manual Confirmation Required:** ${res.confirmationReason ?? res.warning ?? "Review before continuing."}`,
      );
    } else if (res.warning) {
      lines.push(`> **Warning:** ${res.warning}`);
    }
    if (
      !isSample &&
      !isTruncated &&
      !isOutputTruncated &&
      command.kind === "transform" &&
      previewInput.length > 0 &&
      previewInput.length <= MAX_INLINE_HIGHLIGHT_CHARS &&
      res.output.length <= MAX_INLINE_HIGHLIGHT_CHARS &&
      res.output !== previewInput
    ) {
      const inline = formatInlineChangeHighlight(previewInput, res.output, MAX_INLINE_HIGHLIGHT_CHARS);
      if (inline.changed) {
        const hlFence = getSafeFence(inline.summary);
        lines.push(`**Inline Change:**\n${hlFence}text\n${inline.summary}\n${hlFence}`);
      }
    }
    const headerNote = notes.length > 0 ? ` ${notes.join(" · ")}` : "";
    lines.push(`**Preview Output:**${headerNote}\n${fence}text\n${outPreview || "(empty)"}\n${fence}`);
    const canAuthorizeResult = !isSample && !isTruncated && !res.requiresManualConfirmation;
    const previewResult: CommandPreviewResult = {
      markdown: lines.join("\n\n"),
      canQuickRun: command.kind === "generate" ? !res.requiresManualConfirmation : canAuthorizeResult,
      resolvedParams,
      usedSample: isSample,
      result: isSample || isTruncated ? undefined : res,
      cacheKey,
    };
    if (res.requiresManualConfirmation !== undefined) {
      previewResult.requiresManualConfirmation = res.requiresManualConfirmation;
    }
    if (res.confirmationReason !== undefined) {
      previewResult.confirmationReason = res.confirmationReason;
    }
    if (res.duplicateKeys !== undefined) {
      previewResult.duplicateKeys = res.duplicateKeys;
    }
    if (res.approximateDiff !== undefined) {
      previewResult.approximateDiff = res.approximateDiff;
    }
    if (coverageLabel !== undefined) {
      previewResult.shownLines = shownLines;
      previewResult.totalLines = totalLines;
      previewResult.shownChars = shownChars;
      previewResult.totalChars = totalChars;
      previewResult.coverageLabel = coverageLabel;
    }
    if (outputEstimate !== undefined) {
      previewResult.outputEstimate = outputEstimate;
    }
    return previewResult;
  } catch (err) {
    lines.push(
      isTruncated
        ? "Preview limited. View full result to validate the original text."
        : `**Preview Error:** ${err instanceof Error ? err.message : String(err)}`,
    );
    const errResult: CommandPreviewResult = {
      markdown: lines.join("\n\n"),
      canQuickRun: false,
      resolvedParams,
      usedSample: isSample,
      cacheKey,
    };
    if (outputEstimate !== undefined) {
      errResult.outputEstimate = outputEstimate;
    }
    return errResult;
  }
}
