import { Action, ActionPanel, getPreferenceValues, Icon, LaunchProps, List } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useState } from "react";
import { changer, EmailSections } from "./components/EmailList";
import { needsSetup, SetupNeeded, toastUnlessSetup } from "./components/SetupNeeded";
import * as bloop from "./lib/bloop";

/** Bloop's own search, which understands "invoice from Stripe this month". */
export default function SearchMail(props: LaunchProps<{ arguments: Arguments.SearchMail }>) {
  const { showPreview } = getPreferenceValues<Preferences>();
  const [query, setQuery] = useState(props.arguments.query ?? "");
  const words = query.trim();

  const { data, isLoading, error, revalidate, mutate } = useCachedPromise(bloop.searchEmails, [words], {
    execute: words.length > 0,
    keepPreviousData: true,
    onError: toastUnlessSetup("Couldn't search", () => revalidate()),
  });

  // Setup problems get a screen of their own; a failed search shows in the list, keeping the search bar.
  if (needsSetup(error)) return <SetupNeeded error={error} onRetry={revalidate} />;
  const failed = words && error && !data ? error : undefined;

  const emails = words ? (data ?? []) : [];

  return (
    <List
      isLoading={isLoading && words.length > 0}
      isShowingDetail={showPreview && emails.length > 0}
      filtering={false}
      throttle
      searchText={query}
      onSearchTextChange={setQuery}
      searchBarPlaceholder="Search mail: invoice from Stripe this month"
    >
      {failed ? (
        <List.EmptyView
          icon={Icon.Warning}
          title="Couldn't search"
          description={failed.message}
          actions={
            <ActionPanel>
              <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={revalidate} />
            </ActionPanel>
          }
        />
      ) : (
        <List.EmptyView
          icon={words ? Icon.MagnifyingGlass : Icon.Envelope}
          title={words ? "Nothing found" : "Search your mail"}
          description={
            words
              ? "Try fewer words, or a name or address."
              : "Words from who sent it, the subject or the text, and times like “last week” or “this month”."
          }
        />
      )}
      <EmailSections emails={emails} onChange={changer(mutate)} />
    </List>
  );
}
