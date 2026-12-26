import { Action, ActionPanel, Form, useNavigation } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { useEffect, useMemo, useState } from "react";
import { CommandDefinition, ExecutionResult } from "../lib/types";
import { ResultView } from "./ResultView";
import { deliverResult } from "./executor";
import { getHistory } from "./storage";

interface ParameterFormProps {
  command: CommandDefinition;
  initialInput: string;
  initialParams?: Record<string, string>;
  navigationTitle?: string;
  onExecute: (params: Record<string, string>, inputOverride?: string) => Promise<ExecutionResult>;
  onUseAsInput?: (text: string) => void | boolean | Promise<void | boolean>;
}

const NUMBER_FIELD_REGEX = /^-?\d+$/;

export function ParameterForm({
  command,
  initialInput,
  initialParams,
  navigationTitle,
  onExecute,
  onUseAsInput,
}: ParameterFormProps) {
  const { push, pop } = useNavigation();
  const params = useMemo(() => command.parameters ?? [], [command]);
  const [histories, setHistories] = useState<Record<string, string[]>>({});
  const [historiesLoaded, setHistoriesLoaded] = useState<boolean>(!params.some((p) => p.historyKey));
  const [inputText, setInputText] = useState<string>(initialInput);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string | undefined>>({});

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
  }, [params]);

  async function handleSubmit(formValues: Record<string, string>) {
    try {
      const { __input: _ignoredInput, ...values } = formValues;
      void _ignoredInput;
      const nextErrors: Record<string, string | undefined> = {};
      let firstError: { title: string; message: string } | null = null;

      for (const p of params) {
        const raw = values[p.name];
        if (p.required && !raw?.length) {
          const message = `${p.label} is required`;
          nextErrors[p.name] = message;
          firstError ??= { title: "Missing Required Field", message };
          continue;
        }
        if (p.type === "number" && raw !== undefined && raw.trim() !== "" && !NUMBER_FIELD_REGEX.test(raw.trim())) {
          const message = `${p.label} must be a valid integer`;
          nextErrors[p.name] = message;
          firstError ??= { title: "Invalid Number", message };
        }
      }

      if (firstError) {
        setFieldErrors(nextErrors);
        await showFailureToast(firstError.message, { title: firstError.title });
        return;
      }

      setFieldErrors({});
      const effectiveInput = command.kind === "generate" ? undefined : inputText;
      const res = await onExecute(values, effectiveInput);
      if (res.sideEffectOnly) {
        await deliverResult(command, res, "copy", { useHUD: false });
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
                  return await onUseAsInput(text);
                }
              : undefined
          }
        />,
      );
    } catch (err) {
      await showFailureToast(err, { title: "Command failed" });
    }
  }

  return (
    <Form
      isLoading={!historiesLoaded}
      navigationTitle={navigationTitle}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Run Command" onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.Description title="Command" text={command.title} />
      {historiesLoaded
        ? params.map((p) => {
            const initialParam = initialParams?.[p.name];
            const hasInitialParam = initialParam !== undefined && initialParam !== "";
            if (p.type === "select" && p.options) {
              return (
                <Form.Dropdown
                  key={p.name}
                  id={p.name}
                  title={p.label}
                  defaultValue={hasInitialParam ? initialParam : (p.defaultValue ?? p.options[0]?.value)}
                >
                  {p.options.map((opt) => (
                    <Form.Dropdown.Item key={opt.value} value={opt.value} title={opt.title} />
                  ))}
                </Form.Dropdown>
              );
            }
            const recent = histories[p.name];
            const initialValue = hasInitialParam ? initialParam : (p.defaultValue ?? (recent?.[0] || ""));
            return (
              <Form.TextField
                key={p.name}
                id={p.name}
                title={p.label}
                placeholder={p.placeholder ?? p.defaultValue}
                defaultValue={initialValue}
                error={fieldErrors[p.name]}
                onChange={() => {
                  if (fieldErrors[p.name]) {
                    setFieldErrors((prev) => ({ ...prev, [p.name]: undefined }));
                  }
                }}
                info={recent && recent.length > 0 ? `Recent: ${recent.slice(0, 3).join(", ")}` : undefined}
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
