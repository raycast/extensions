import { Action, ActionPanel, Icon, List, type LaunchProps } from "@raycast/api";
import { useState } from "react";
import { LookupResult } from "./components/lookup-result";
import { parseQuery } from "./lib/query";

/** With text from the argument or a fallback search, goes straight to the result. */
export default function Command(props: LaunchProps<{ arguments: Arguments.LookUp }>) {
  const given = props.arguments.query || props.fallbackText || "";
  const query = parseQuery(given);
  return query ? <LookupResult query={query} /> : <Search initial={given} />;
}

/** Waits for Return, so half-typed names are never sent. */
function Search({ initial }: { initial: string }) {
  const [text, setText] = useState(initial);
  const query = parseQuery(text);
  return (
    <List
      searchText={text}
      onSearchTextChange={setText}
      searchBarPlaceholder="IP address, domain, ASN or CIDR range"
    >
      {query ? (
        <List.Item
          icon={Icon.MagnifyingGlass}
          title={`Look up ${query.value}`}
          actions={
            <ActionPanel>
              <Action.Push
                title="Look up"
                icon={Icon.MagnifyingGlass}
                target={<LookupResult query={query} />}
              />
            </ActionPanel>
          }
        />
      ) : (
        <List.EmptyView
          icon={Icon.MagnifyingGlass}
          title={text.trim() ? "Keep Typing" : "Look Up an IP or Domain"}
          description="For example 8.8.8.8, example.com, AS15169 or 10.0.0.0/22"
        />
      )}
    </List>
  );
}
