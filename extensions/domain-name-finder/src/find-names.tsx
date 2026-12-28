import { Action, ActionPanel, Form, Icon, List, useNavigation } from "@raycast/api";
import { FormValidation, useForm, usePromise } from "@raycast/utils";
import { useRef } from "react";
import { findNames } from "./api";
import { DomainSections } from "./domain-item";

function delay(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException("Aborted", "AbortError"));
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new DOMException("Aborted", "AbortError"));
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

function Names({ idea, ending }: { idea: string; ending: string }) {
  const firstAbort = useRef<AbortController>(null);
  const moreAbort = useRef<AbortController>(null);
  const moreReadyAt = useRef<number | null>(null);

  // The first names come within seconds. A longer search goes on behind them, and is asked for once when it is due.
  const {
    data: first,
    isLoading: loadingFirst,
    error,
    revalidate,
  } = usePromise(
    async (q: string, e: string) => {
      moreReadyAt.current = null;
      const result = await findNames(q, e === "any" ? null : [e], firstAbort.current?.signal);
      if (result.moreAfter !== null) {
        moreReadyAt.current = Date.now() + result.moreAfter * 1000;
      }
      return result;
    },
    [idea, ending],
    {
      abortable: firstAbort,
      failureToastOptions: { title: "Could not find names" },
    },
  );

  const moreAfter = first?.moreAfter ?? null;
  const {
    data: more,
    isLoading: loadingMore,
    error: moreError,
    revalidate: revalidateMore,
  } = usePromise(
    async (q: string, e: string, waitSeconds: number) => {
      const signal = moreAbort.current?.signal;
      const remainingMs =
        moreReadyAt.current !== null ? Math.max(0, moreReadyAt.current - Date.now()) : waitSeconds * 1000;
      if (remainingMs > 0) {
        await delay(remainingMs, signal);
      }
      return findNames(q, e === "any" ? null : [e], signal);
    },
    [idea, ending, moreAfter ?? 0],
    {
      abortable: moreAbort,
      execute: moreAfter !== null,
      failureToastOptions: { title: "Could not find more names" },
    },
  );

  const firstNames = first?.names ?? [];
  const moreNames = more?.names ?? [];
  const names = [...firstNames, ...moreNames.filter((d) => !firstNames.some((h) => h.domain === d.domain))];
  const isLoading = loadingFirst || (moreAfter !== null && loadingMore);
  const waiting = !loadingFirst && moreAfter !== null && loadingMore;
  const activeError = error ?? moreError;
  const retry = error ? revalidate : revalidateMore;

  return (
    <List isLoading={isLoading} navigationTitle={idea} searchBarPlaceholder="Filter the names">
      {activeError && !isLoading && names.length === 0 ? (
        <List.EmptyView
          icon={Icon.ExclamationMark}
          title="Could Not Find Names"
          description={activeError.message || "Check your connection and try again."}
          actions={
            <ActionPanel>
              <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={retry} />
            </ActionPanel>
          }
        />
      ) : names.length === 0 ? (
        <List.EmptyView
          icon={Icon.LightBulb}
          title={isLoading ? "Looking for Free Names" : "No Free Names Found"}
          description={
            isLoading ? "The first ones take a few seconds." : "Describe it in other words, or allow any ending."
          }
        />
      ) : (
        <DomainSections domains={names} />
      )}
      {waiting && names.length > 0 && <List.Item title="More names are on their way" icon={Icon.Clock} />}
    </List>
  );
}

export default function FindNames() {
  const { push } = useNavigation();
  const { handleSubmit, itemProps } = useForm<{ idea: string; ending: string }>({
    onSubmit: ({ idea, ending }) => push(<Names idea={idea.trim()} ending={ending} />),
    validation: { idea: FormValidation.Required },
  });

  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Find Names" icon={Icon.MagnifyingGlass} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.TextArea title="What Is It" placeholder="A mobile dog groomer in Austin" {...itemProps.idea} />
      <Form.Dropdown title="Ending" storeValue {...itemProps.ending}>
        <Form.Dropdown.Item title=".com" value="com" />
        <Form.Dropdown.Item title=".ai" value="ai" />
        <Form.Dropdown.Item title=".io" value="io" />
        <Form.Dropdown.Item title="Any Ending" value="any" />
      </Form.Dropdown>
    </Form>
  );
}
