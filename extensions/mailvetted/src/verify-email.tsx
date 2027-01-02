import {
  Action,
  ActionPanel,
  Alert,
  Clipboard,
  Color,
  Icon,
  Keyboard,
  List,
  confirmAlert,
  getSelectedText,
  openExtensionPreferences,
  updateCommandMetadata,
  type LaunchProps,
} from "@raycast/api";
import { useCachedPromise, usePromise } from "@raycast/utils";
import { useRef, useState } from "react";
import { ResultDetail, SavedDetail } from "./components/result-detail";
import { fetchAccount, hasApiKey, usingTestKey } from "./lib/api";
import { MailvettedError, type Account, type State, type VerifyResult } from "./lib/client";
import { extractEmail } from "./lib/email";
import { formatWhen, useHistory } from "./lib/history";
import { STATES, reasonText, stateOf } from "./lib/labels";

const KEYS_URL = "https://mailvetted.com/account#api";
const CHECK_ID = "verify-target";
type Filter = State | "all";

export function creditsLabel(account: Account | undefined): string | undefined {
  if (!account) return undefined;
  if (account.test_key) return "Test key";
  if (account.unlimited) return "Unlimited credits";
  const n = account.available_credits ?? account.credits ?? 0;
  return `${n.toLocaleString()} ${n === 1 ? "credit" : "credits"}`;
}

/** Shown next to the command in root search, so the balance is visible before opening it. */
export function showCreditsInRootSearch(account: Account | undefined) {
  const label = creditsLabel(account);
  updateCommandMetadata({ subtitle: label ? `Mailvetted · ${label}` : "Mailvetted" }).catch(() => undefined);
}

export default function VerifyEmailCommand(props: LaunchProps<{ arguments: Arguments.VerifyEmail }>) {
  const history = useHistory();
  // Root-search text reaches a fallback command as `fallbackText`, not as an argument.
  const launched = extractEmail(props.arguments?.email || props.fallbackText || "");

  const onVerified = async (result: VerifyResult) => {
    await history.add(result);
    fetchAccount().then(showCreditsInRootSearch, () => showCreditsInRootSearch(undefined));
  };

  if (launched && hasApiKey()) {
    return <ResultDetail email={launched} onVerified={onVerified} />;
  }
  return <SearchView history={history} initialText={props.arguments?.email || props.fallbackText || ""} />;
}

function SearchView({ history, initialText }: { history: ReturnType<typeof useHistory>; initialText: string }) {
  const [searchText, setSearchText] = useState(initialText);
  const [filter, setFilter] = useState<Filter>("all");
  const touched = useRef(initialText.length > 0);
  const keySet = hasApiKey();

  // Prefill from what the user already has in hand: the selection first, then the clipboard.
  usePromise(
    async () => {
      if (touched.current) return undefined;
      const selected = await getSelectedText().catch(() => undefined);
      const text = selected && extractEmail(selected) ? selected : await Clipboard.readText().catch(() => undefined);
      return extractEmail(text ?? "");
    },
    [],
    {
      onData: (email) => {
        // Reading the selection can take a moment: never overwrite something already typed.
        if (email && !touched.current) setSearchText(email);
      },
    },
  );

  const [accountError, setAccountError] = useState<Error | undefined>(undefined);
  const { data: cachedAccount, revalidate: refreshAccount } = useCachedPromise(fetchAccount, [], {
    execute: keySet,
    keepPreviousData: true,
    onData: (account) => {
      setAccountError(undefined);
      showCreditsInRootSearch(account);
    },
    onError: (error) => {
      // Shown in the list itself (below), so a refused key or a network problem is never mistaken for an empty history.
      setAccountError(error);
      showCreditsInRootSearch(undefined);
    },
  });
  // A failed read must not leave the last balance on show as if it were current.
  const account = accountError ? undefined : cachedAccount;
  const credits = creditsLabel(account);

  const onVerified = async (result: VerifyResult) => {
    await history.add(result);
    refreshAccount();
  };

  const target = extractEmail(searchText);
  const query = searchText.trim().toLowerCase();
  const rows = history.entries.filter(
    (e) =>
      (filter === "all" || stateOf(e.result.state) === filter) &&
      (!query || target !== undefined || e.email.toLowerCase().includes(query)),
  );

  if (!keySet) {
    return (
      <List searchBarPlaceholder="Email address to verify…">
        <List.EmptyView
          icon={Icon.Key}
          title="Add your Mailvetted API key"
          description="Create a free key at mailvetted.com under My account > API keys, then press Enter to add it."
          actions={
            <ActionPanel>
              <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
              <Action.OpenInBrowser title="Create an API Key" url={KEYS_URL} />
            </ActionPanel>
          }
        />
      </List>
    );
  }

  const testKey = usingTestKey();
  const emptyDescription = testKey
    ? "Test key: results are free samples and are not saved to history. Try deliverable@example.com, risky@, catchall@, disposable@ or unknown@."
    : `Type or paste an address and press Enter.${credits ? ` ${credits} left.` : ""}`;

  return (
    <List
      isLoading={history.isLoading}
      searchText={searchText}
      onSearchTextChange={(text) => {
        touched.current = true;
        setSearchText(text);
      }}
      searchBarPlaceholder="Email address to verify…"
      selectedItemId={target ? CHECK_ID : undefined}
      searchBarAccessory={
        <List.Dropdown tooltip="Filter history" value={filter} onChange={(v) => setFilter(v as Filter)}>
          <List.Dropdown.Item title="All Results" value="all" icon={Icon.List} />
          {(Object.keys(STATES) as State[]).map((s) => (
            <List.Dropdown.Item key={s} title={STATES[s].label} value={s} icon={STATES[s].icon} />
          ))}
        </List.Dropdown>
      }
    >
      {accountError && !target ? (
        <List.Section title="Account">
          <List.Item
            id="account-error"
            icon={{ source: Icon.ExclamationMark, tintColor: Color.Red }}
            title={
              accountError instanceof MailvettedError && accountError.needsKey
                ? "Mailvetted did not accept the API key"
                : "Could not reach Mailvetted"
            }
            subtitle={accountError.message}
            actions={
              <ActionPanel>
                {accountError instanceof MailvettedError && accountError.needsKey ? (
                  <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
                ) : (
                  <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={refreshAccount} />
                )}
              </ActionPanel>
            }
          />
        </List.Section>
      ) : null}

      {target ? (
        <List.Section title="Verify">
          <List.Item
            id={CHECK_ID}
            icon={Icon.MagnifyingGlass}
            title={target}
            subtitle={testKey ? "Test key · no credits" : "Verify this address"}
            accessories={credits ? [{ text: credits, icon: Icon.Coins }] : []}
            actions={
              <ActionPanel>
                <Action.Push
                  title="Verify Email"
                  icon={Icon.MagnifyingGlass}
                  target={<ResultDetail email={target} onVerified={onVerified} />}
                />
                <Action.CopyToClipboard title="Copy Email" content={target} />
              </ActionPanel>
            }
          />
        </List.Section>
      ) : null}

      {rows.length > 0 ? (
        <List.Section title="History" subtitle={String(rows.length)}>
          {rows.map((entry) => {
            const s = STATES[stateOf(entry.result.state)];
            return (
              <List.Item
                key={entry.email}
                icon={s.icon}
                title={entry.email}
                subtitle={reasonText(entry.result.reason)}
                keywords={[s.label]}
                accessories={[
                  { tag: { value: s.label, color: s.color } },
                  { text: `${entry.result.score ?? 0}`, tooltip: "Score out of 100" },
                  { date: new Date(entry.verifiedAt), tooltip: formatWhen(entry.verifiedAt) },
                ]}
                actions={
                  <ActionPanel>
                    <ActionPanel.Section>
                      <Action.Push
                        title="Show Result"
                        icon={Icon.Eye}
                        target={
                          <SavedDetail result={entry.result} verifiedAt={entry.verifiedAt} onVerified={onVerified} />
                        }
                      />
                      <Action.Push
                        title="Verify Again"
                        icon={Icon.ArrowClockwise}
                        shortcut={Keyboard.Shortcut.Common.Refresh}
                        target={<ResultDetail email={entry.email} onVerified={onVerified} />}
                      />
                      <Action.CopyToClipboard title="Copy Email" content={entry.email} />
                    </ActionPanel.Section>
                    <ActionPanel.Section>
                      <Action
                        title="Remove from History"
                        icon={Icon.Trash}
                        style={Action.Style.Destructive}
                        shortcut={Keyboard.Shortcut.Common.Remove}
                        onAction={async () => {
                          const ok = await confirmAlert({
                            title: "Remove this result?",
                            message: `The saved result for ${entry.email} is deleted from this device. This cannot be undone.`,
                            primaryAction: { title: "Remove", style: Alert.ActionStyle.Destructive },
                          });
                          if (ok) await history.remove(entry.email);
                        }}
                      />
                      <Action
                        title="Clear History"
                        icon={Icon.XMarkCircle}
                        style={Action.Style.Destructive}
                        shortcut={Keyboard.Shortcut.Common.RemoveAll}
                        onAction={async () => {
                          const ok = await confirmAlert({
                            title: "Clear verification history?",
                            message: "The saved results on this device are deleted. This cannot be undone.",
                            primaryAction: { title: "Clear", style: Alert.ActionStyle.Destructive },
                          });
                          if (ok) await history.clear();
                        }}
                      />
                    </ActionPanel.Section>
                  </ActionPanel>
                }
              />
            );
          })}
        </List.Section>
      ) : null}

      {!target ? (
        <List.EmptyView
          icon={{ source: Icon.Envelope, tintColor: Color.Blue }}
          title={searchText.trim() ? "Keep typing a full email address" : "Verify an email address"}
          description={emptyDescription}
          actions={
            testKey ? (
              <ActionPanel>
                <Action
                  title="Try a Sample Address"
                  icon={Icon.Wand}
                  onAction={() => setSearchText("deliverable@example.com")}
                />
              </ActionPanel>
            ) : undefined
          }
        />
      ) : null}
    </List>
  );
}
