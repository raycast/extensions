import { Action, ActionPanel, Icon, List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useState } from "react";
import { callMemberTool, type Json, ORIGIN } from "./lib/api";
import { signOut } from "./lib/auth";
import { CheckDetail } from "./lib/check-view";
import { ErrorEmptyView } from "./lib/errors";
import { scoreText, STRATEGIES, verdictIcon } from "./lib/format";

type CheckRow = {
  id: string;
  address: string | null;
  postcode: string | null;
  score: number | null;
  verdict: string | null;
  url: string;
};

type CheckList = { total: number; offset: number; more: boolean; checks: CheckRow[] };

const PAGE = 20;

export default function Command() {
  const [query, setQuery] = useState("");
  const [strategy, setStrategy] = useState("");
  // Signed out from here: show that, rather than asking to sign in again at once.
  const [signedOut, setSignedOut] = useState(false);
  // Not cached between runs: a member's saved addresses must not outlive a sign-out.
  const { data, isLoading, error, revalidate, pagination } = usePromise(
    (q: string, s: string) => async (options: { page: number }) => {
      const args: Json = { limit: PAGE, offset: options.page * PAGE };
      if (q.trim()) args.query = q.trim();
      if (s) args.strategy = s;
      const reply = await callMemberTool<CheckList>("list_checks", args);
      return { data: reply.checks ?? [], hasMore: reply.more === true };
    },
    [query, strategy],
    { execute: !signedOut },
  );

  return (
    <List
      isLoading={isLoading}
      pagination={pagination}
      throttle
      onSearchTextChange={setQuery}
      searchBarPlaceholder="Search by address or postcode"
      searchBarAccessory={
        <List.Dropdown tooltip="Scored as" storeValue onChange={setStrategy}>
          <List.Dropdown.Item title="Lead Strategy" value="" />
          {STRATEGIES.map((s) => (
            <List.Dropdown.Item key={s.value} title={s.title} value={s.value} />
          ))}
        </List.Dropdown>
      }
    >
      {signedOut ? (
        <List.EmptyView
          icon={Icon.Logout}
          title="Signed out of What Property"
          description="Sign in again to see your checks."
          actions={
            <ActionPanel>
              <Action title="Sign in" icon={Icon.Person} onAction={() => setSignedOut(false)} />
            </ActionPanel>
          }
        />
      ) : error ? (
        <ErrorEmptyView error={error} onRetry={revalidate} />
      ) : (
        <List.EmptyView
          icon={Icon.House}
          title={query ? "No checks match" : "No checks yet"}
          description="Check a property to save it here."
          actions={
            <ActionPanel>
              <Action.OpenInBrowser title="Open New Check" url={`${ORIGIN}/new-check`} />
            </ActionPanel>
          }
        />
      )}
      {(signedOut ? [] : (data ?? [])).map((check) => (
        <List.Item
          key={check.id}
          icon={verdictIcon(check.verdict)}
          title={check.address ?? "Checked property"}
          subtitle={check.postcode ?? undefined}
          accessories={[{ text: check.verdict ?? "" }, { tag: scoreText(check.score) }]}
          actions={
            <ActionPanel>
              <Action.Push title="Show Check" icon={Icon.Eye} target={<CheckDetail id={check.id} />} />
              <Action.OpenInBrowser title="Open Full Check" url={check.url} />
              <Action.CopyToClipboard
                title="Copy Address"
                content={[check.address, check.postcode].filter(Boolean).join(", ")}
              />
              <ActionPanel.Section>
                <Action
                  title="Sign out of What Property"
                  icon={Icon.Logout}
                  style={Action.Style.Destructive}
                  onAction={() => signOut().then(() => setSignedOut(true))}
                />
              </ActionPanel.Section>
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
