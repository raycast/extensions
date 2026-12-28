import { Action, ActionPanel, Form, Icon, List, useNavigation } from "@raycast/api";
import { FormValidation, showFailureToast, useForm } from "@raycast/utils";
import { useCallback, useEffect, useState } from "react";
import { type Domain, findNames } from "./api";
import { DomainSections } from "./domain-item";

function Names({ idea, ending }: { idea: string; ending: string }) {
  const [names, setNames] = useState<Domain[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [waiting, setWaiting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  const ask = useCallback(
    async (signal: AbortSignal) => {
      const { names: found, moreAfter } = await findNames(idea, ending === "any" ? null : [ending], signal);
      setNames((had) => [...had, ...found.filter((d) => !had.some((h) => h.domain === d.domain))]);
      return moreAfter;
    },
    [idea, ending],
  );

  // The first names come within seconds. A longer search goes on behind them, and is asked for once when it is due.
  useEffect(() => {
    const controller = new AbortController();
    let timer: NodeJS.Timeout | undefined;
    setError(null);
    setIsLoading(true);
    const failed = (err: unknown) => {
      if (controller.signal.aborted) return;
      setError(err instanceof Error ? err.message : "Check your connection and try again.");
      showFailureToast(err, { title: "Could not find names" });
    };
    const done = () => {
      setWaiting(false);
      setIsLoading(false);
    };
    ask(controller.signal)
      .then((moreAfter) => {
        if (moreAfter === null || controller.signal.aborted) return done();
        setWaiting(true);
        timer = setTimeout(() => ask(controller.signal).catch(failed).finally(done), moreAfter * 1000);
      })
      .catch((err) => {
        failed(err);
        done();
      });
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [ask, attempt]);

  return (
    <List isLoading={isLoading} navigationTitle={idea} searchBarPlaceholder="Filter the names">
      {error && !isLoading && names.length === 0 ? (
        <List.EmptyView
          icon={Icon.ExclamationMark}
          title="Could Not Find Names"
          description={error}
          actions={
            <ActionPanel>
              <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={() => setAttempt((n) => n + 1)} />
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
