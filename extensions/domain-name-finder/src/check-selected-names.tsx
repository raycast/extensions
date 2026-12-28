import { Action, ActionPanel, Clipboard, Icon, List, getSelectedText } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useState } from "react";
import { checkDomains } from "./api";
import { DomainSections } from "./domain-item";
import { MOST_NAMES, domainsIn } from "./names";

/** The text selected in the app in front, or else the last copied text. */
async function chosenText(): Promise<string> {
  const selected = await getSelectedText().catch(() => "");
  return selected.trim() || (await Clipboard.readText()) || "";
}

export default function CheckSelectedNames() {
  const [ending, setEnding] = useState("com");
  const { data: text, isLoading: reading, error: readError, revalidate: retryRead } = usePromise(chosenText);
  const domains = text ? domainsIn(text, ending) : [];
  const {
    data = [],
    isLoading,
    error,
    revalidate,
  } = usePromise((list: string[]) => checkDomains(list), [domains], {
    execute: domains.length > 0,
    failureToastOptions: { title: "Could not check these names" },
  });
  const activeError = readError ?? error;

  return (
    <List
      isLoading={reading || isLoading}
      searchBarPlaceholder="Filter the checked names"
      searchBarAccessory={
        <List.Dropdown tooltip="Ending for names without one" storeValue onChange={setEnding}>
          {["com", "ai", "io", "co", "app", "dev"].map((e) => (
            <List.Dropdown.Item key={e} title={`.${e}`} value={e} />
          ))}
        </List.Dropdown>
      }
    >
      {activeError && !reading && !isLoading ? (
        <List.EmptyView
          icon={Icon.ExclamationMark}
          title="Could Not Check These Names"
          description={activeError.message || "Check your connection and try again."}
          actions={
            <ActionPanel>
              <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={readError ? retryRead : revalidate} />
            </ActionPanel>
          }
        />
      ) : data.length === 0 ? (
        <List.EmptyView
          icon={Icon.TextSelection}
          title={reading || isLoading ? "Checking the Names" : "No Names Found"}
          description={`Select or copy a list of names or domains in any app, up to ${MOST_NAMES}, then run this command again.`}
        />
      ) : (
        <DomainSections domains={data} />
      )}
    </List>
  );
}
