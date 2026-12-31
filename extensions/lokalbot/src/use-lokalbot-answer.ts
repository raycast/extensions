import { usePromise } from "@raycast/utils";
import { useRef } from "react";
import { AskOutcome, CliMissingError, CliOutdatedError, runAsk } from "./cli";

export interface AskRequest {
  args: string[];
  input?: string;
}

export type AnswerState =
  | { kind: "idle" }
  | { kind: "loading" }
  | { kind: "done"; outcome: AskOutcome }
  | { kind: "failed"; title: string; message: string };

export function useLokalBotAnswer(request: AskRequest | null): {
  state: AnswerState;
  retry: () => void;
} {
  const abortable = useRef<AbortController | null>(null);
  const key = request ? JSON.stringify(request) : null;
  const { data, error, isLoading, revalidate } = usePromise(
    async (requestKey: string | null) => {
      if (requestKey === null) return;
      const { args, input } = JSON.parse(requestKey) as AskRequest;
      const outcome = await runAsk(args, {
        input,
        signal: abortable.current?.signal,
      });
      return { requestKey, outcome };
    },
    [key],
    { abortable, execute: key !== null, onError: () => {} },
  );

  let state: AnswerState;
  if (key === null) {
    state = { kind: "idle" };
  } else if (isLoading) {
    state = { kind: "loading" };
  } else if (error) {
    const title =
      error instanceof CliMissingError
        ? "LokalBot CLI not found"
        : error instanceof CliOutdatedError
          ? "Update LokalBot"
          : "LokalBot could not answer";
    state = { kind: "failed", title, message: error.message };
  } else if (data?.requestKey === key) {
    state = { kind: "done", outcome: data.outcome };
  } else {
    state = { kind: "loading" };
  }
  return { state, retry: revalidate };
}
