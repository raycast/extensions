import { Detail, LaunchType, launchCommand } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { useEffect, useState } from "react";
import { ALL_COMMANDS } from "../lib/commands";
import { describeResolvedInputSource, requiresCompareSecondInput, ResolvedInputSource } from "../lib/inputSource";
import { needsSigningKey, savedStep } from "../lib/pipelines";
import { CommandDefinition, ExecutionResult } from "../lib/types";
import { ParameterForm } from "./ParameterForm";
import { ResultView } from "./ResultView";
import { executeCommandDefinition, readInputAndClipboard } from "./executor";
import { getLastOperation } from "./storage";

type RepeatLastState =
  | { status: "loading" }
  | { status: "error"; title: string; message: string }
  | {
      status: "form";
      command: CommandDefinition;
      params: Record<string, string>;
      input: string;
      clipboard: string;
      resolvedSource: ResolvedInputSource;
      inputSourceLabel: string;
    }
  | {
      status: "result";
      command: CommandDefinition;
      result: ExecutionResult;
      input?: string;
      inputSourceLabel: string;
    };

export function RepeatLastView() {
  const [state, setState] = useState<RepeatLastState>({ status: "loading" });

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const operation = await getLastOperation();
        if (!operation) {
          if (!cancelled) {
            setState({
              status: "error",
              title: "Nothing to Repeat",
              message: "No previous operation has been recorded yet.",
            });
          }
          return;
        }
        const command = ALL_COMMANDS.find((candidate) => candidate.id === operation.commandId);
        if (!command) {
          if (!cancelled) {
            setState({
              status: "error",
              title: "Cannot Repeat Last Operation",
              message: `Command "${operation.commandId}" is no longer available.`,
            });
          }
          return;
        }
        const { input, clipboard, resolvedSource } = await readInputAndClipboard();
        const inputSourceLabel = describeResolvedInputSource(resolvedSource);
        const params = savedStep({ commandId: command.id, params: operation.params }).params;
        const mustPrompt =
          needsSigningKey({ commandId: command.id, params }) ||
          requiresCompareSecondInput(command.id, params, resolvedSource, resolvedSource) ||
          (command.kind === "transform" && !input);
        if (mustPrompt) {
          if (!cancelled) {
            setState({ status: "form", command, params, input, clipboard, resolvedSource, inputSourceLabel });
          }
          return;
        }
        const result = await executeCommandDefinition(command, params, input, clipboard);
        if (!cancelled) {
          setState({
            status: "result",
            command,
            result,
            input: command.kind === "generate" ? undefined : input,
            inputSourceLabel,
          });
        }
      } catch (err) {
        if (!cancelled) {
          setState({
            status: "error",
            title: "Cannot Repeat Last Operation",
            message: err instanceof Error ? err.message : String(err),
          });
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  if (state.status === "loading") {
    return <Detail isLoading markdown="### Repeat Last Operation\n\nLoading last operation..." />;
  }

  if (state.status === "error") {
    return <Detail markdown={`### ${state.title}\n\n${state.message}`} />;
  }

  if (state.status === "form") {
    return (
      <ParameterForm
        command={state.command}
        navigationTitle={`Repeat: ${state.command.title}`}
        initialInput={state.input}
        inputSourceLabel={state.inputSourceLabel}
        initialParams={state.params}
        onExecute={async (params, override) => {
          if (requiresCompareSecondInput(state.command.id, params, state.resolvedSource, state.resolvedSource)) {
            throw new Error("Enter a second input; clipboard is also the first input.");
          }
          return executeCommandDefinition(state.command, params, override ?? state.input, state.clipboard);
        }}
      />
    );
  }

  return (
    <ResultView
      command={state.command}
      result={state.result}
      input={state.input}
      inputSourceLabel={state.inputSourceLabel}
      onUseAsInput={async (text) => {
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
      }}
    />
  );
}
