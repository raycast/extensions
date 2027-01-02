import { Action, ActionPanel, Color, Icon, Keyboard, List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useState } from "react";
import { Answer, RecordType, propagation } from "./lib";
import { useHostInput } from "./use-host-input";

const TYPES: RecordType[] = ["A", "AAAA", "CNAME", "MX", "NS", "TXT"];

function status(answer: Answer, expected?: string[]) {
  if (answer.error) return { icon: Icon.QuestionMarkCircle, color: Color.SecondaryText, text: "no answer" };
  if (!expected) return { icon: Icon.Circle, color: Color.SecondaryText, text: "not compared" };
  const same = [...(answer.values ?? [])].sort().join("\n") === [...expected].sort().join("\n");
  return same
    ? { icon: Icon.CheckCircle, color: Color.Green, text: "matches" }
    : { icon: Icon.ExclamationMark, color: Color.Yellow, text: "differs" };
}

export function PropagationList({ initial }: { initial?: string }) {
  const { text, setText, host, suggestion, confirm } = useHostInput(initial);
  const [type, setType] = useState<RecordType>("A");
  const { data, error, isLoading, revalidate } = usePromise(propagation, [host ?? "", type], { execute: !!host });
  const shown = host && !isLoading ? data : undefined;
  const matching = shown?.answers.filter((a) => status(a, shown.expected).text === "matches").length;
  const join = (values: string[]) => values.join(", ") || "none";

  const retry = (
    <Action
      title="Check Again"
      icon={Icon.ArrowClockwise}
      shortcut={Keyboard.Shortcut.Common.Refresh}
      onAction={revalidate}
    />
  );
  const actions = (value: string) => (
    <ActionPanel>
      <Action.CopyToClipboard content={value} />
      {retry}
    </ActionPanel>
  );

  return (
    <List
      filtering={false}
      searchText={text}
      onSearchTextChange={setText}
      searchBarPlaceholder="Domain, URL or email address"
      isLoading={!!host && isLoading}
      searchBarAccessory={
        <List.Dropdown tooltip="Record type" value={type} onChange={(value) => setType(value as RecordType)}>
          {TYPES.map((t) => (
            <List.Dropdown.Item key={t} title={t} value={t} />
          ))}
        </List.Dropdown>
      }
    >
      {!shown && (
        <List.EmptyView
          icon={error ? Icon.XMarkCircle : Icon.Globe}
          title={error ? "Lookup failed" : host ? "Checking…" : suggestion ? `Check ${suggestion}?` : "Enter a domain"}
          description={
            error?.message ?? (suggestion && "Found on your clipboard. Nothing is sent until you press Enter.")
          }
          actions={
            suggestion ? (
              <ActionPanel>
                <Action title="Check Propagation" icon={Icon.MagnifyingGlass} onAction={confirm} />
              </ActionPanel>
            ) : (
              error && <ActionPanel>{retry}</ActionPanel>
            )
          }
        />
      )}
      {shown && (
        <>
          <List.Section title="Authoritative">
            {shown.expected ? (
              <List.Item icon={Icon.Star} title={join(shown.expected)} actions={actions(join(shown.expected))} />
            ) : (
              <List.Item
                icon={{ source: Icon.XMarkCircle, tintColor: Color.Red }}
                title="Lookup failed"
                subtitle={shown.expectedError}
                actions={actions(shown.expectedError ?? "")}
              />
            )}
          </List.Section>
          <List.Section
            title="Public Resolvers"
            subtitle={shown.expected && `${matching} of ${shown.answers.length} match`}
          >
            {shown.answers.map((a) => {
              const s = status(a, shown.expected);
              const value = a.error ?? join(a.values ?? []);
              return (
                <List.Item
                  key={a.ip}
                  icon={{ source: s.icon, tintColor: s.color }}
                  title={a.name}
                  subtitle={value}
                  accessories={[{ text: a.region }, { tag: { value: s.text, color: s.color } }]}
                  actions={actions(value)}
                />
              );
            })}
          </List.Section>
        </>
      )}
    </List>
  );
}
