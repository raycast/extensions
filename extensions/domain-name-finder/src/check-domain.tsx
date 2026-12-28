import { Action, ActionPanel, Icon, type LaunchProps, List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useRef, useState } from "react";
import { type Domain, checkDomains, checkName } from "./api";
import { DomainSections } from "./domain-item";
import { POPULAR_ENDINGS, toDomain, toLabel } from "./names";

/** The domain as typed first, then the same name in the other endings. */
async function look(text: string, all: boolean, signal?: AbortSignal): Promise<Domain[]> {
  const exact = toDomain(text);
  const label = exact ? exact.split(".")[0] : toLabel(text);
  if (label.length < 2) return [];
  const [typed, others] = await Promise.all([
    exact ? checkDomains([exact], signal) : [],
    checkName(label, all ? null : POPULAR_ENDINGS, signal),
  ]);
  return [...typed, ...others.filter((d) => d.domain !== exact)];
}

export default function CheckDomain({ arguments: args }: LaunchProps<{ arguments: Arguments.CheckDomain }>) {
  const [text, setText] = useState(args.name ?? "");
  const [endings, setEndings] = useState("popular");
  const abortable = useRef<AbortController>(null);
  const hasQuery = text.trim().length > 1;
  const {
    data = [],
    isLoading,
    error,
    revalidate,
  } = usePromise(
    (query: string, which: string) => look(query, which === "all", abortable.current?.signal),
    [text, endings],
    { abortable, execute: hasQuery, failureToastOptions: { title: "Could not check this name" } },
  );
  const shown = hasQuery ? data : [];
  const exact = toDomain(text);

  return (
    <List
      isLoading={isLoading}
      searchText={text}
      onSearchTextChange={setText}
      throttle
      searchBarPlaceholder="Type a name, or a full domain like acme.com"
      searchBarAccessory={
        <List.Dropdown tooltip="Endings" storeValue onChange={setEndings}>
          <List.Dropdown.Item title="Popular Endings" value="popular" />
          <List.Dropdown.Item title="50 Endings" value="all" />
        </List.Dropdown>
      }
    >
      {hasQuery && error && !isLoading ? (
        <List.EmptyView
          icon={Icon.ExclamationMark}
          title="Could Not Check This Name"
          description={error.message || "Check your connection and try again."}
          actions={
            <ActionPanel>
              <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={revalidate} />
            </ActionPanel>
          }
        />
      ) : shown.length === 0 ? (
        <List.EmptyView
          icon={Icon.Globe}
          title={isLoading ? "Asking the Registries" : "Type a Name"}
          description="See in which endings it is still free, and what each one costs."
        />
      ) : (
        <DomainSections domains={shown} exact={exact} />
      )}
    </List>
  );
}
