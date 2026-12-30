import { Action, ActionPanel, Detail, Icon, LaunchType, launchCommand, useNavigation } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { ReactElement, useEffect, useState, useRef } from "react";
import { buildDirectCommandParams, InlineCommandArguments } from "../lib/directRun";
import { describeResolvedInputSource, ResolvedInputSource, requiresCompareSecondInput } from "../lib/inputSource";
import { savedStep } from "../lib/pipelines";
import { CommandDefinition, ExecutionResult } from "../lib/types";
import { ParameterForm } from "./ParameterForm";
import { ResultView } from "./ResultView";
import { commandNeedsInput, deliverResult, executeCommandDefinition, readInputAndClipboard } from "./executor";
import { getDirectCommandAction } from "./settings";

export interface DirectOptionListRenderProps {
  command: CommandDefinition;
  initialInput: string;
  clipboardText: string;
  resolvedSource: ResolvedInputSource;
  onUseAsInput: (text: string, params?: Record<string, string>) => Promise<boolean>;
}

export interface DirectCommandProps {
  command: CommandDefinition;
  inlineArguments?: InlineCommandArguments;
  renderOptionList?: (props: DirectOptionListRenderProps) => ReactElement;
}

type DirectViewState =
  | { status: "loading" }
  | { status: "optionList" }
  | { status: "form" }
  | { status: "result"; result: ExecutionResult }
  | { status: "error"; message: string }
  | { status: "done"; message: string };

function hasAnyInlineArgument(inlineArgs: Partial<Record<string, string>> | undefined): boolean {
  if (!inlineArgs) {
    return false;
  }
  return Object.values(inlineArgs).some((val) => val !== undefined && val !== "");
}

function canRenderOptionList(command: CommandDefinition): boolean {
  return (
    command.customView === "optionList" &&
    Boolean(command.parameters?.some((p) => p.type === "select" && (p.options?.length ?? 0) > 0))
  );
}

export function DirectCommand({ command, inlineArguments, renderOptionList }: DirectCommandProps) {
  const { push } = useNavigation();
  const [viewState, setViewState] = useState<DirectViewState>({ status: "loading" });
  const [inputText, setInputText] = useState("");
  const [clipboardText, setClipboardText] = useState("");
  const [resolvedSource, setResolvedSource] = useState<ResolvedInputSource>("empty");
  const [lastParams, setLastParams] = useState<Record<string, string>>({});
  const inputSourceLabel = describeResolvedInputSource(resolvedSource);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const {
        input: initial,
        clipboard: clip,
        resolvedSource: source,
      } = commandNeedsInput(command)
        ? await readInputAndClipboard()
        : { input: "", clipboard: "", resolvedSource: "empty" as const };

      if (cancelled) {
        return;
      }

      setClipboardText(clip);
      setInputText(initial);
      setResolvedSource(source);

      if (renderOptionList && canRenderOptionList(command) && !hasAnyInlineArgument(inlineArguments)) {
        setViewState({ status: "optionList" });
        return;
      }

      const hasParams = (command.parameters?.length ?? 0) > 0;
      const { params, hasAllRequired } = buildDirectCommandParams(command, inlineArguments);
      setLastParams(params);
      const shouldRunDirectly = !hasParams || hasAllRequired;

      if (!shouldRunDirectly || requiresCompareSecondInput(command.id, params, source, source)) {
        setViewState({ status: "form" });
        return;
      }

      try {
        const action = getDirectCommandAction();
        const hasInline = hasAnyInlineArgument(inlineArguments);
        const res = await executeCommandDefinition(command, params, initial, clip, {
          saveStickyParams: hasInline,
        });
        if (cancelled) {
          return;
        }
        if (res.sideEffectOnly) {
          const delivery = await deliverResult(command, res, "paste", { useHUD: true });
          if (!cancelled) {
            setViewState({
              status: "done",
              message:
                delivery.status === "cancelled" ? "Cancelled — no changes made." : (res.message ?? command.title),
            });
          }
        } else if (action === "paste" && !res.warning && !res.requiresManualConfirmation) {
          const delivery = await deliverResult(command, res, "paste", { useHUD: true });
          if (!cancelled) {
            if (delivery.status === "cancelled") {
              setViewState({ status: "result", result: res });
            } else {
              setViewState({
                status: "done",
                message: res.message ?? `${res.copyOnly ? "Copied" : "Pasted"}: ${command.title}`,
              });
            }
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
  }, [command, inlineArguments, renderOptionList]);

  const hasParams = (command.parameters?.length ?? 0) > 0;

  const formParams = useRef<Record<string, string>>({});
  const handleUseAsInput = async (text: string, params = lastParams): Promise<boolean> => {
    try {
      await launchCommand({
        name: "index",
        type: LaunchType.UserInitiated,
        context: {
          initialInput: text,
          initialChainInput: inputText,
          chainSteps: [savedStep({ commandId: command.id, params })],
        },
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
      inputSourceLabel={inputSourceLabel}
      initialParams={lastParams}
      onExecute={(params, override) => {
        if (requiresCompareSecondInput(command.id, params, resolvedSource, resolvedSource)) {
          throw new Error("Enter a second input or choose a text slot; clipboard is also the first input.");
        }
        formParams.current = savedStep({ commandId: command.id, params }).params;
        return executeCommandDefinition(command, params, override ?? inputText, clipboardText);
      }}
      onUseAsInput={(text) => handleUseAsInput(text, formParams.current)}
    />
  );

  if (viewState.status === "loading") {
    return <Detail isLoading markdown={`Running **${command.title}**...`} />;
  }

  if (viewState.status === "optionList" && renderOptionList) {
    return renderOptionList({
      command,
      initialInput: inputText,
      clipboardText,
      resolvedSource,
      onUseAsInput: handleUseAsInput,
    });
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
        inputSourceLabel={inputSourceLabel}
        onUseAsInput={handleUseAsInput}
        onChangeParameters={hasParams ? () => push(renderParameterForm()) : undefined}
      />
    );
  }

  return renderParameterForm();
}
