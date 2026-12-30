import { pasteShortcut, replaceShortcut, viewShortcut } from "./shortcuts";
import { Action, ActionPanel, Form, Icon, Keyboard, List, useNavigation } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { describeResolvedInputSource, ResolvedInputSource } from "../lib/inputSource";
import { PipelineStep } from "../lib/pipelines";
import { getSafeFence } from "../lib/text";
import { applyRegexReplacement, evaluateRegex, evaluateRegexTestCases } from "../lib/transforms/regexTest";
import { CommandDefinition } from "../lib/types";
import { ResultView } from "./ResultView";
import { readInputAndClipboard, deliverResult } from "./executor";
import { recordCommandUsage } from "./storage";

const FLAG_OPTIONS = [
  { title: "gm (global, multiline)", value: "gm" },
  { title: "gim (global, insensitive, multiline)", value: "gim" },
  { title: "g (global)", value: "g" },
  { title: "gi (global, insensitive)", value: "gi" },
  { title: "gu (global, unicode)", value: "gu" },
  { title: "gms (global, multiline, dotAll)", value: "gms" },
  { title: "gims (all flags)", value: "gims" },
];

const EXAMPLE_PATTERNS = [
  { title: "Emails", pattern: "[\\w.+-]+@[\\w-]+\\.[\\w.-]+", description: "Match email addresses" },
  { title: "URLs", pattern: "https?://[^\\s]+", description: "Match HTTP/HTTPS URLs" },
  { title: "Numbers", pattern: "-?\\d+(?:\\.\\d+)?", description: "Match integers and decimals" },
  { title: "Key=Value", pattern: "(\\w+)=([^\\s&]+)", description: "Capture key ($1) and value ($2)" },
];

interface RegexTesterViewProps {
  command: CommandDefinition;
  initialInput?: string;
  chainSteps?: PipelineStep[];
  onUseAsInput?: (text: string, params: Record<string, string>) => void | boolean | Promise<void | boolean>;
  onExecuted?: () => void;
}

export function RegexTesterView({ command, initialInput, chainSteps, onUseAsInput, onExecuted }: RegexTesterViewProps) {
  const { push, pop } = useNavigation();
  const hasInitialInput = initialInput !== undefined;
  const [inputText, setInputText] = useState<string>(initialInput ?? "");
  const [resolvedSource, setResolvedSource] = useState<ResolvedInputSource>(hasInitialInput ? "selection" : "empty");
  const [isCustomInput, setIsCustomInput] = useState(false);
  const inputSourceLabel = isCustomInput ? "Custom" : describeResolvedInputSource(resolvedSource);
  const [isLoading, setIsLoading] = useState<boolean>(!hasInitialInput);
  const [pattern, setPattern] = useState<string>("");
  const [flags, setFlags] = useState<string>("gm");
  const refreshSeqRef = useRef(0);

  const loadInput = useCallback(async () => {
    const seq = ++refreshSeqRef.current;
    setIsLoading(true);
    try {
      const { input, resolvedSource: nextSource } = await readInputAndClipboard();
      if (seq !== refreshSeqRef.current) {
        return;
      }
      setInputText(input);
      setResolvedSource(nextSource);
      setIsCustomInput(false);
    } finally {
      if (seq === refreshSeqRef.current) {
        setIsLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    if (hasInitialInput) {
      return;
    }
    void loadInput();
    return () => {
      refreshSeqRef.current += 1;
    };
  }, [hasInitialInput, loadInput]);

  const evalResult = useMemo(() => evaluateRegex(inputText, pattern, flags), [inputText, pattern, flags]);
  const allMatchesText = useMemo(() => evalResult.matches.map((m) => m.match).join("\n"), [evalResult.matches]);
  const lines = useMemo(() => inputText.split(/\r?\n/), [inputText]);

  const recordUse = useCallback(async () => {
    try {
      await recordCommandUsage(command.id);
    } catch {
      // Non-fatal
    }
    onExecuted?.();
  }, [command.id, onExecuted]);

  const history = { input: inputText, stepIds: chainSteps?.map((s) => s.commandId), params: { pattern, flags } };

  async function sendMatches(mode: "copy" | "paste", output = allMatchesText) {
    try {
      const delivery = await deliverResult(command, { output, history }, mode);
      if (delivery.status === "cancelled") {
        return;
      }
      await recordUse();
    } catch (error) {
      await showFailureToast(error, { title: "Could not deliver matches" });
    }
  }

  function openReplacementForm() {
    push(
      <Form
        navigationTitle="Test / Apply Replacement"
        actions={
          <ActionPanel>
            <Action.SubmitForm
              title="Preview Replacement"
              icon={Icon.Eye}
              onSubmit={async (values: { replacement: string }) => {
                try {
                  const { output, count } = applyRegexReplacement(inputText, pattern, flags, values.replacement ?? "");
                  const message = `Replaced ${count} match${count === 1 ? "" : "es"}`;
                  await recordUse();
                  push(
                    <ResultView
                      command={{ ...command, title: `${command.title} — Replace` }}
                      result={{ output, message, history }}
                      input={inputText}
                      inputSourceLabel={inputSourceLabel}
                      onUseAsInput={
                        onUseAsInput
                          ? async (text) => {
                              pop();
                              pop();
                              return await onUseAsInput(text, {
                                pattern,
                                flags,
                                operation: "replace",
                                replacement: values.replacement ?? "",
                              });
                            }
                          : undefined
                      }
                    />,
                  );
                } catch (err) {
                  await showFailureToast(err, { title: "Replacement failed" });
                }
              }}
            />
          </ActionPanel>
        }
      >
        <Form.Description title="Pattern" text={`/${pattern}/${flags}`} />
        <Form.TextField
          id="replacement"
          title="Replacement"
          placeholder="e.g. $1, $<name>, $&, \n, \t"
          defaultValue=""
        />
      </Form>,
    );
  }

  function openMultiSampleTestCases() {
    push(
      <Form
        navigationTitle="Run Multi-Sample Test Cases"
        actions={
          <ActionPanel>
            <Action.SubmitForm
              title="Run Test Cases"
              icon={Icon.Checkmark}
              onSubmit={async (values: { cases: string }) => {
                if (!pattern) {
                  await showFailureToast("Enter a regex pattern first.", { title: "Missing Pattern" });
                  return;
                }
                const rawLines = (values.cases ?? "").split(/\r?\n/).filter((l) => l.trim().length > 0);
                if (rawLines.length === 0) {
                  await showFailureToast("Add at least one test case.", { title: "No Test Cases" });
                  return;
                }
                const parsedCases = rawLines.map((raw) => {
                  const match = /^(.*?)\s*(?:=>|\|)\s*(\d+)\s*$/.exec(raw);
                  if (match) {
                    return { input: match[1], expectedCount: Number(match[2]) };
                  }
                  return { input: raw };
                });
                const results = evaluateRegexTestCases(pattern, flags, parsedCases);
                const passedCount = results.filter((r) => r.passed).length;
                push(
                  <List navigationTitle={`Test Cases (${passedCount}/${results.length} passed)`} isShowingDetail={true}>
                    {results.map((r, idx) => {
                      const expectedLabel =
                        r.expectedCount !== undefined ? `expected ${r.expectedCount}` : "no expectation";
                      const summary = `actual ${r.actualCount} (${expectedLabel})`;
                      const matchLines = r.matches.map(
                        (m) => `- #${m.index}: \`${m.match.replace(/\r?\n/g, "↵") || "(empty)"}\``,
                      );
                      const md = [
                        `### Case #${idx + 1}: ${r.passed ? "PASS" : "FAIL"}`,
                        `**Pattern:** \`/${pattern}/${flags}\``,
                        `**Input:** \`${r.input.replace(/\r?\n/g, "↵")}\``,
                        r.error ? `> **Error:** ${r.error}` : `**Matches:** ${r.actualCount} (${expectedLabel})`,
                        matchLines.length > 0 ? matchLines.join("\n") : "",
                      ]
                        .filter(Boolean)
                        .join("\n\n");
                      return (
                        <List.Item
                          key={`case-${idx}`}
                          title={`#${idx + 1} ${r.input || "(empty)"}`}
                          subtitle={summary}
                          icon={r.passed ? Icon.Checkmark : Icon.XMarkCircle}
                          detail={<List.Item.Detail markdown={md} />}
                        />
                      );
                    })}
                  </List>,
                );
              }}
            />
          </ActionPanel>
        }
      >
        <Form.Description title="Pattern" text={pattern ? `/${pattern}/${flags}` : "(enter a pattern first)"} />
        <Form.TextArea
          id="cases"
          title="Test Cases (one per line)"
          placeholder={"user@example.com => 1\nnot-an-email => 0\na@b.co and c@d.io => 2"}
          info="Format: sample text => expected match count (count is optional)."
        />
      </Form>,
    );
  }

  function openCustomInputEditor() {
    push(
      <Form
        navigationTitle="Edit Input Text"
        actions={
          <ActionPanel>
            <Action.SubmitForm
              title="Use This Input"
              onSubmit={(values: { text: string }) => {
                setInputText(values.text ?? "");
                setIsCustomInput(true);
                pop();
              }}
            />
          </ActionPanel>
        }
      >
        <Form.TextArea
          id="text"
          title="Input Text"
          defaultValue={inputText}
          placeholder="Text to test regex against..."
        />
      </Form>,
    );
  }

  const inputPreview = inputText.length > 800 ? `${inputText.slice(0, 800)}…` : inputText;
  const inputFence = getSafeFence(inputPreview);

  return (
    <List
      navigationTitle={`${command.title} · ${inputSourceLabel}`}
      isLoading={isLoading}
      isShowingDetail={true}
      filtering={false}
      searchText={pattern}
      onSearchTextChange={setPattern}
      searchBarPlaceholder="Type regex pattern (e.g. id=(\d+))..."
      searchBarAccessory={
        <List.Dropdown tooltip="Regex Flags" value={flags} onChange={setFlags}>
          <List.Dropdown.Section title="Flags">
            {FLAG_OPTIONS.map((opt) => (
              <List.Dropdown.Item key={opt.value} value={opt.value} title={opt.title} />
            ))}
          </List.Dropdown.Section>
        </List.Dropdown>
      }
    >
      {!pattern ? (
        <List.Section title="Quick Example Patterns">
          {EXAMPLE_PATTERNS.map((ex) => (
            <List.Item
              key={ex.title}
              title={ex.title}
              subtitle={ex.pattern}
              icon={Icon.MagnifyingGlass}
              detail={
                <List.Item.Detail
                  markdown={`### ${ex.title}\n\n${ex.description}\n\n\`/${ex.pattern}/${flags}\`\n\n**Current Input:**\n${inputFence}text\n${inputPreview || "(empty)"}\n${inputFence}`}
                />
              }
              actions={
                <ActionPanel>
                  <Action title="Use Example Pattern" icon={Icon.Play} onAction={() => setPattern(ex.pattern)} />
                  <Action
                    title="Run Multi-Sample Test Cases"
                    icon={Icon.CheckList}
                    onAction={openMultiSampleTestCases}
                  />
                  <Action
                    title="Edit Input Text"
                    icon={Icon.Pencil}
                    shortcut={Keyboard.Shortcut.Common.Edit}
                    onAction={openCustomInputEditor}
                  />
                  <Action
                    title="Refresh Input"
                    icon={Icon.ArrowClockwise}
                    shortcut={Keyboard.Shortcut.Common.Refresh}
                    onAction={() => void loadInput()}
                  />
                </ActionPanel>
              }
            />
          ))}
        </List.Section>
      ) : evalResult.error ? (
        <List.Item
          title="Invalid Regular Expression"
          subtitle={evalResult.error}
          icon={Icon.ExclamationMark}
          detail={
            <List.Item.Detail markdown={`### Invalid Regex\n\n\`/${pattern}/${flags}\`\n\n> ${evalResult.error}`} />
          }
          actions={
            <ActionPanel>
              <Action title="Run Multi-Sample Test Cases" icon={Icon.CheckList} onAction={openMultiSampleTestCases} />
              <Action
                title="Edit Input Text"
                icon={Icon.Pencil}
                shortcut={Keyboard.Shortcut.Common.Edit}
                onAction={openCustomInputEditor}
              />
              <Action
                title="Refresh Input"
                icon={Icon.ArrowClockwise}
                shortcut={Keyboard.Shortcut.Common.Refresh}
                onAction={() => void loadInput()}
              />
            </ActionPanel>
          }
        />
      ) : evalResult.matches.length === 0 ? (
        <List.Item
          title="No matches found"
          subtitle={`/${pattern}/${flags}`}
          icon={Icon.XMarkCircle}
          detail={
            <List.Item.Detail
              markdown={`### No Matches\n\n\`/${pattern}/${flags}\` matched 0 times.\n\n**Input:**\n${inputFence}text\n${inputPreview || "(empty)"}\n${inputFence}`}
            />
          }
          actions={
            <ActionPanel>
              <Action title="Run Multi-Sample Test Cases" icon={Icon.CheckList} onAction={openMultiSampleTestCases} />
              <Action
                title="Edit Input Text"
                icon={Icon.Pencil}
                shortcut={Keyboard.Shortcut.Common.Edit}
                onAction={openCustomInputEditor}
              />
              <Action
                title="Refresh Input"
                icon={Icon.ArrowClockwise}
                shortcut={Keyboard.Shortcut.Common.Refresh}
                onAction={() => void loadInput()}
              />
            </ActionPanel>
          }
        />
      ) : (
        <List.Section
          title={`Matches (${evalResult.matches.length}${evalResult.truncated ? "+" : ""})`}
          subtitle={`/${pattern}/${flags}`}
        >
          {evalResult.matches.map((m) => {
            const matchFence = getSafeFence(m.match);
            const lineContext = lines[m.line - 1] ?? "";
            const ctxFence = getSafeFence(lineContext);
            const groupLines = m.groups.map((g, idx) => `- \`$${idx + 1}\`: \`${g || "(empty)"}\``);
            const namedLines = Object.entries(m.namedGroups).map(([k, v]) => `- \`$<${k}>\`: \`${v || "(empty)"}\``);
            const detailMd = [
              `### Match #${m.index} (Line ${m.line}, Col ${m.column})`,
              `${matchFence}text\n${m.match || "(empty match)"}\n${matchFence}`,
              groupLines.length > 0 ? `**Capture Groups:**\n${groupLines.join("\n")}` : "",
              namedLines.length > 0 ? `**Named Groups:**\n${namedLines.join("\n")}` : "",
              `**Line Context:**\n${ctxFence}text\n${lineContext}\n${ctxFence}`,
            ]
              .filter(Boolean)
              .join("\n\n");

            return (
              <List.Item
                key={`match-${m.index}-${m.start}`}
                title={`#${m.index}  ${m.match.replace(/\r?\n/g, "↵") || "(empty)"}`}
                subtitle={`L${m.line}:C${m.column}`}
                detail={<List.Item.Detail markdown={detailMd} />}
                actions={
                  <ActionPanel>
                    <Action title="Copy All Matches" icon={Icon.Clipboard} onAction={() => void sendMatches("copy")} />
                    <Action
                      title="View All Matches"
                      icon={Icon.Eye}
                      shortcut={viewShortcut}
                      onAction={() =>
                        push(
                          <ResultView
                            command={command}
                            input={inputText}
                            inputSourceLabel={inputSourceLabel}
                            statusLabel={evalResult.truncated ? "Truncated Matches" : "Full Result"}
                            result={{
                              output: allMatchesText,
                              history,
                              warning: evalResult.truncated ? "Match limit reached" : undefined,
                            }}
                          />,
                        )
                      }
                    />
                    <Action
                      title="Paste All Matches"
                      shortcut={pasteShortcut}
                      icon={Icon.Document}

                      onAction={() => void sendMatches("paste")}
                    />
                    <Action
                      title="Copy This Match"
                      icon={Icon.Clipboard}
                      shortcut={Keyboard.Shortcut.Common.Copy}
                      onAction={async () => {
                        await sendMatches("copy", m.match);
                      }}
                    />
                    <Action
                      title="Test / Apply Replacement"
                      icon={Icon.Replace}
                      shortcut={replaceShortcut}
                      onAction={openReplacementForm}
                    />
                    <Action
                      title="Run Multi-Sample Test Cases"
                      icon={Icon.CheckList}
                      onAction={openMultiSampleTestCases}
                    />
                    <Action
                      title="Edit Input Text"
                      icon={Icon.Pencil}
                      shortcut={Keyboard.Shortcut.Common.Edit}
                      onAction={openCustomInputEditor}
                    />
                    <Action
                      title="Refresh Input"
                      icon={Icon.ArrowClockwise}
                      shortcut={Keyboard.Shortcut.Common.Refresh}
                      onAction={() => void loadInput()}
                    />
                  </ActionPanel>
                }
              />
            );
          })}
        </List.Section>
      )}
    </List>
  );
}
