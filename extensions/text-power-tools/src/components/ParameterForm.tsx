import { Action, ActionPanel, Form, Toast, showToast, useNavigation } from "@raycast/api";
import { useEffect, useState } from "react";
import { CommandDefinition, ExecutionResult } from "../lib/types";
import { ResultView } from "./ResultView";
import { getHistory, pushHistory } from "./storage";

interface ParameterFormProps {
  command: CommandDefinition;
  initialInput: string;
  initialParams?: Record<string, string>;
  onExecute: (params: Record<string, string>, inputOverride?: string) => Promise<ExecutionResult | null>;
  onUseAsInput?: (text: string) => void | Promise<void>;
}

export function ParameterForm({ command, initialInput, initialParams, onExecute, onUseAsInput }: ParameterFormProps) {
  const { push, pop } = useNavigation();
  const params = command.parameters ?? [];
  const [histories, setHistories] = useState<Record<string, string[]>>({});
  const [historiesLoaded, setHistoriesLoaded] = useState<boolean>(!params.some((p) => p.historyKey));
  const [inputText, setInputText] = useState<string>(initialInput);

  useEffect(() => {
    setInputText(initialInput);
  }, [initialInput]);

  useEffect(() => {
    let cancelled = false;
    if (!params.some((p) => p.historyKey)) {
      setHistoriesLoaded(true);
      return;
    }
    (async () => {
      const loaded: Record<string, string[]> = {};
      for (const p of params) {
        if (p.historyKey) {
          loaded[p.name] = await getHistory(p.historyKey);
        }
      }
      if (!cancelled) {
        setHistories(loaded);
        setHistoriesLoaded(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [command.id]);

  async function handleSubmit(values: Record<string, string>) {
    try {
      for (const p of params) {
        if (p.required && !values[p.name]?.length) {
          await showToast({ style: Toast.Style.Failure, title: `${p.label} is required` });
          return;
        }
      }
      for (const p of params) {
        if (p.historyKey && values[p.name]) {
          await pushHistory(p.historyKey, values[p.name]);
        }
      }
      const effectiveInput = command.kind === "generate" ? undefined : inputText;
      const res = await onExecute(values, effectiveInput);
      if (res) {
        if (command.kind === "setSlot") {
          pop();
          return;
        }
        push(
          <ResultView
            command={command}
            result={res}
            input={effectiveInput}
            onChangeParameters={() => pop()}
            onUseAsInput={
              onUseAsInput
                ? async (text: string) => {
                    setInputText(text);
                    await onUseAsInput(text);
                  }
                : undefined
            }
          />,
        );
      }
    } catch (err) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Command failed",
        message: err instanceof Error ? err.message : String(err),
      });
    }
  }

  return (
    <Form
      isLoading={!historiesLoaded}
      navigationTitle={command.title}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Run Command" onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.Description title="Command" text={command.title} />
      {historiesLoaded
        ? params.map((p) => {
            if (p.type === "select" && p.options) {
              return (
                <Form.Dropdown
                  key={p.name}
                  id={p.name}
                  title={p.label}
                  defaultValue={initialParams?.[p.name] ?? p.defaultValue ?? p.options[0]?.value}
                >
                  {p.options.map((opt) => (
                    <Form.Dropdown.Item key={opt.value} value={opt.value} title={opt.title} />
                  ))}
                </Form.Dropdown>
              );
            }
            const recent = histories[p.name];
            const initialValue = initialParams?.[p.name] ?? p.defaultValue ?? (recent?.[0] || "");
            return (
              <Form.TextField
                key={p.name}
                id={p.name}
                title={p.label}
                placeholder={p.placeholder ?? p.defaultValue}
                defaultValue={initialValue}
                info={recent && recent.length > 0 ? `Recent: ${recent.slice(0, 3).join(", ")}` : p.description}
              />
            );
          })
        : null}
      {command.kind === "transform" ? (
        <>
          <Form.Separator />
          <Form.TextArea
            id="__input"
            title="Input Text"
            value={inputText}
            onChange={setInputText}
            placeholder="Text to transform..."
          />
        </>
      ) : null}
    </Form>
  );
}
