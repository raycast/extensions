import { Action, ActionPanel, Clipboard, Detail, Form, Icon, useNavigation } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { useMemo, useState } from "react";
import { formatInlineChangeHighlight, formatUnifiedDiff } from "../lib/diff";
import { runDefinition } from "../lib/execute";
import { formatLineCharStats, formatParamSummary } from "../lib/preview";
import { getSafeFence } from "../lib/text";
import { CommandDefinition, ExecutionResult, TransformSettings } from "../lib/types";
import { getTransformSettings } from "./settings";

export interface CompareSettingsOutcome {
  resultA?: ExecutionResult;
  resultB?: ExecutionResult;
  errorA?: string;
  errorB?: string;
  markdown: string;
}

/**
 * Pure side-by-side comparison runner on a fixed input.
 * Never mutates defaults, sticky params, usage stats, or output history.
 */
export function compareTwoConfigurations(
  command: CommandDefinition,
  input: string,
  clipboard: string,
  settings: TransformSettings,
  paramsA: Record<string, string>,
  paramsB: Record<string, string>,
): CompareSettingsOutcome {
  if (command.kind !== "transform" && command.kind !== "generate") {
    return {
      errorA: "Command does not support side-by-side comparison.",
      errorB: "Command does not support side-by-side comparison.",
      markdown: `### ${command.title}\n\nThis command cannot be compared across configurations.`,
    };
  }

  let resultA: ExecutionResult | undefined;
  let resultB: ExecutionResult | undefined;
  let errorA: string | undefined;
  let errorB: string | undefined;

  try {
    resultA = runDefinition(command, { input, clipboard, params: paramsA, settings });
  } catch (err) {
    errorA = err instanceof Error ? err.message : String(err);
  }
  try {
    resultB = runDefinition(command, { input, clipboard, params: paramsB, settings });
  } catch (err) {
    errorB = err instanceof Error ? err.message : String(err);
  }

  const summaryA = formatParamSummary(command, paramsA) || "defaults";
  const summaryB = formatParamSummary(command, paramsB) || "defaults";

  const sections: string[] = [
    `### Compare Two Settings — ${command.title}`,
    `_Fixed input: ${formatLineCharStats(input)} (defaults and sticky params are not modified)_`,
    `**Config A:** ${summaryA}`,
    errorA
      ? `> **Error (A):** ${errorA}`
      : (() => {
          const out = resultA?.output ?? "";
          const fence = getSafeFence(out);
          return `**Output A** (${formatLineCharStats(out)}):\n${fence}text\n${out || "(empty)"}\n${fence}`;
        })(),
    `**Config B:** ${summaryB}`,
    errorB
      ? `> **Error (B):** ${errorB}`
      : (() => {
          const out = resultB?.output ?? "";
          const fence = getSafeFence(out);
          return `**Output B** (${formatLineCharStats(out)}):\n${fence}text\n${out || "(empty)"}\n${fence}`;
        })(),
  ];

  if (resultA && resultB) {
    if (resultA.output === resultB.output) {
      sections.push("**Comparison:** Identical outputs.");
    } else {
      const inline = formatInlineChangeHighlight(resultA.output, resultB.output);
      const diff = formatUnifiedDiff(resultA.output, resultB.output);
      const approxSuffix = diff.approximate ? " (approximate)" : "";
      if (
        resultA.output.length <= 240 &&
        resultB.output.length <= 240 &&
        !resultA.output.includes("\n") &&
        !resultB.output.includes("\n")
      ) {
        const inlineFence = getSafeFence(`${inline.before}\n${inline.after}`);
        sections.push(
          `**Inline Change (A → B):**\n${inlineFence}text\n- ${inline.before}\n+ ${inline.after}\n${inlineFence}`,
        );
      }
      if (diff.changed) {
        const diffFence = getSafeFence(diff.diff);
        sections.push(
          `**Diff (A → B):** +${diff.added} / -${diff.removed} lines${approxSuffix}\n${diffFence}diff\n${diff.diff}\n${diffFence}`,
        );
      }
    }
  }

  return { resultA, resultB, errorA, errorB, markdown: sections.join("\n\n") };
}

export interface CompareSettingsViewProps {
  command: CommandDefinition;
  input: string;
  clipboard: string;
  initialParamsA: Record<string, string>;
  initialParamsB: Record<string, string>;
}

export function CompareSettingsView({
  command,
  input,
  clipboard,
  initialParamsA,
  initialParamsB,
}: CompareSettingsViewProps) {
  const { push, pop } = useNavigation();
  const [paramsA, setParamsA] = useState<Record<string, string>>(() => ({ ...initialParamsA }));
  const [paramsB, setParamsB] = useState<Record<string, string>>(() => ({ ...initialParamsB }));

  const comparison = useMemo(
    () => compareTwoConfigurations(command, input, clipboard, getTransformSettings(), paramsA, paramsB),
    [command, input, clipboard, paramsA, paramsB],
  );

  function openEditConfigForm(target: "A" | "B") {
    const current = target === "A" ? paramsA : paramsB;
    const defs = command.parameters ?? [];
    push(
      <Form
        navigationTitle={`Edit Config ${target}`}
        actions={
          <ActionPanel>
            <Action.SubmitForm
              title={`Apply Config ${target}`}
              icon={Icon.Checkmark}
              onSubmit={(values: Record<string, string>) => {
                const next = { ...current, ...values };
                if (target === "A") {
                  setParamsA(next);
                } else {
                  setParamsB(next);
                }
                pop();
              }}
            />
          </ActionPanel>
        }
      >
        <Form.Description title="Note" text="Changes apply only to this comparison and are not saved as defaults." />
        {defs.map((p) => {
          const val = current[p.name] ?? p.defaultValue ?? "";
          if (p.type === "select" && p.options) {
            return (
              <Form.Dropdown key={p.name} id={p.name} title={p.label} defaultValue={val || p.options[0]?.value}>
                {p.options.map((opt) => (
                  <Form.Dropdown.Item key={opt.value} value={opt.value} title={opt.title} />
                ))}
              </Form.Dropdown>
            );
          }
          if (p.type === "text" && p.multiline) {
            return <Form.TextArea key={p.name} id={p.name} title={p.label} defaultValue={val} />;
          }
          return <Form.TextField key={p.name} id={p.name} title={p.label} defaultValue={val} />;
        })}
      </Form>,
    );
  }

  return (
    <Detail
      navigationTitle={`Compare Settings · ${command.title}`}
      markdown={comparison.markdown}
      actions={
        <ActionPanel>
          <Action title="Edit Config a" icon={Icon.Pencil} onAction={() => openEditConfigForm("A")} />
          <Action title="Edit Config B" icon={Icon.Pencil} onAction={() => openEditConfigForm("B")} />
          <Action
            title="Swap Config a & B"
            icon={Icon.Switch}
            onAction={() => {
              const prevA = paramsA;
              setParamsA(paramsB);
              setParamsB(prevA);
            }}
          />
          {comparison.resultA ? (
            <Action
              title="Copy Output a"
              icon={Icon.Clipboard}
              onAction={async () => {
                try {
                  await Clipboard.copy(comparison.resultA?.output ?? "");
                } catch (err) {
                  await showFailureToast(err, { title: "Failed to copy Output A" });
                }
              }}
            />
          ) : null}
          {comparison.resultB ? (
            <Action
              title="Copy Output B"
              icon={Icon.Clipboard}
              onAction={async () => {
                try {
                  await Clipboard.copy(comparison.resultB?.output ?? "");
                } catch (err) {
                  await showFailureToast(err, { title: "Failed to copy Output B" });
                }
              }}
            />
          ) : null}
        </ActionPanel>
      }
    />
  );
}
