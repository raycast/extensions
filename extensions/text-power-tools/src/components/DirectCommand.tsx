import { Action, ActionPanel, Detail, Icon, LaunchType, launchCommand, useNavigation } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { useEffect, useState } from "react";
import { CommandDefinition, ExecutionResult } from "../lib/types";
import { ParameterForm } from "./ParameterForm";
import { ResultView } from "./ResultView";
import { commandNeedsInput, deliverResult, executeCommandDefinition, readInputAndClipboard } from "./executor";
import { getDirectCommandAction } from "./settings";

interface DirectCommandProps {
  command: CommandDefinition;
  inlineArguments?: Partial<Record<string, string>>;
}

type DirectViewState =
  | { status: "loading" }
  | { status: "form" }
  | { status: "result"; result: ExecutionResult }
  | { status: "error"; message: string }
  | { status: "done"; message: string };

function buildEffectiveParams(
  definition: CommandDefinition,
  inlineArgs: Partial<Record<string, string>> | undefined,
): { params: Record<string, string>; hasAllRequired: boolean } {
  const defs = definition.parameters ?? [];
  const params: Record<string, string> = {};
  let hasAllRequired = true;

  for (const p of defs) {
    const raw = inlineArgs?.[p.name];
    const hasInlineValue = raw !== undefined && raw !== "";
    const value = hasInlineValue ? raw : (p.defaultValue ?? "");
    params[p.name] = value;
    if ((p.required && value === "") || (p.requireInlineSelection && !hasInlineValue)) {
      hasAllRequired = false;
    }
  }

  return { params, hasAllRequired };
}

export function DirectCommand({ command, inlineArguments }: DirectCommandProps) {
  const { push } = useNavigation();
  const [viewState, setViewState] = useState<DirectViewState>({ status: "loading" });
  const [inputText, setInputText] = useState("");
  const [clipboardText, setClipboardText] = useState("");
  const [lastParams, setLastParams] = useState<Record<string, string>>({});

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { input: initial, clipboard: clip } = commandNeedsInput(command)
        ? await readInputAndClipboard()
        : { input: "", clipboard: "" };

      if (cancelled) {
        return;
      }

      setClipboardText(clip);
      setInputText(initial);

      const hasParams = (command.parameters?.length ?? 0) > 0;
      const { params, hasAllRequired } = buildEffectiveParams(command, inlineArguments);
      setLastParams(params);
      const shouldRunDirectly = !hasParams || hasAllRequired;

      if (!shouldRunDirectly) {
        setViewState({ status: "form" });
        return;
      }

      try {
        const action = getDirectCommandAction();
        const res = await executeCommandDefinition(command, params, initial, clip);
        if (cancelled) {
          return;
        }
        if (res.sideEffectOnly) {
          await deliverResult(command, res, "paste", { useHUD: true });
          if (!cancelled) {
            setViewState({ status: "done", message: res.message ?? command.title });
          }
        } else if (action === "paste" && !res.warning) {
          await deliverResult(command, res, "paste", { useHUD: true });
          if (!cancelled) {
            setViewState({
              status: "done",
              message: res.message ?? `${res.copyOnly ? "Copied" : "Pasted"}: ${command.title}`,
            });
          }
        } else {
          setViewState({ status: "result", result: res });
        }
      } catch (err) {
        if (!cancelled) {
          setViewState({ status: "error", message: err instanceof Error ? err.message : String(err) });
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [command, inlineArguments]);

  const hasParams = (command.parameters?.length ?? 0) > 0;

  const handleUseAsInput = async (text: string): Promise<boolean> => {
    try {
      await launchCommand({
        name: "index",
        type: LaunchType.UserInitiated,
        context: { initialInput: text },
      });
      return true;
    } catch (err) {
      await showFailureToast(err, { title: "Failed to open Text Power Tools" });
      return false;
    }
  };

  const renderParameterForm = () => (
    <ParameterForm
      command={command}
      initialInput={inputText}
      initialParams={lastParams}
      onExecute={(params, override) => executeCommandDefinition(command, params, override ?? inputText, clipboardText)}
      onUseAsInput={handleUseAsInput}
    />
  );

  if (viewState.status === "loading") {
    return <Detail isLoading markdown={`Running **${command.title}**...`} />;
  }

  if (viewState.status === "error") {
    return (
      <Detail
        markdown={`### Error running ${command.title}\n\n${viewState.message}`}
        actions={
          hasParams ? (
            <ActionPanel>
              <Action title="Change Parameters" icon={Icon.Gear} onAction={() => push(renderParameterForm())} />
            </ActionPanel>
          ) : undefined
        }
      />
    );
  }

  if (viewState.status === "done") {
    return <Detail markdown={`### ${command.title}\n\n${viewState.message}`} />;
  }

  if (viewState.status === "result") {
    return (
      <ResultView
        command={command}
        result={viewState.result}
        input={command.kind === "generate" ? undefined : inputText}
        onUseAsInput={handleUseAsInput}
        onChangeParameters={hasParams ? () => push(renderParameterForm()) : undefined}
      />
    );
  }

  return renderParameterForm();
}
