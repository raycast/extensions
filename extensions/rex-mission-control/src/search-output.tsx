import { Action, ActionPanel, Icon, Keyboard, List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useMemo, useState } from "react";
import { reveal } from "./lib/open";
import { script } from "./lib/rex";
import { RunRexDoctorAction, showError } from "./lib/setup";

/** A terminal pane as assets/scrollback.lua returns it, with its text split into lines */
type Pane = { session_id: string; session: string; window_id: string; tab: number; block_id: string; lines: string[] };
type Match = { pane: Pane; index: number; line: string };
type Group = { id: string; label: string; matches: Match[]; total: number };

const MIN_QUERY = 2;
const MAX_MATCHES = 100;
const CONTEXT = 8;
// Scrollback can reach tens of MiB a pane; only its newest part is searched
const PANE_BYTES = 256 * 1024;
// Lua has one kind of table, so an empty list arrives as {}
const list = <T,>(value: unknown) => (Array.isArray(value) ? (value as T[]) : []);

/** Every terminal pane on this Mac with its screen and scrollback */
async function readPanes(): Promise<Pane[]> {
  const { panes } = await script<{ panes?: unknown }>("", "scrollback.lua", { max_bytes: PANE_BYTES }, 1024 ** 3);
  return list<Omit<Pane, "lines"> & { text: string }>(panes).map(({ text, ...pane }) => ({
    ...pane,
    lines: text.split("\n"),
  }));
}

function context({ pane, index }: Match) {
  const start = Math.max(0, index - CONTEXT);
  const lines = pane.lines.slice(start, index + CONTEXT + 1);
  const text = lines.map((line, i) => (start + i === index ? "▶ " : "  ") + line).join("\n");
  // Terminal output can hold backticks, so the fence is longer than any run of them and nothing in it renders
  const longest = Math.max(2, ...(text.match(/`+/g) ?? []).map((run) => run.length));
  const fence = "`".repeat(longest + 1);
  return `${fence}\n${text}\n${fence}`;
}

function search(panes: Pane[], query: string) {
  const groups = new Map<string, Group>();
  for (const pane of panes) {
    // The same line in two panes is two places to go to; within a pane only its newest is kept
    const seen = new Set<string>();
    for (let index = pane.lines.length - 1; index >= 0; index--) {
      const line = pane.lines[index];
      if (!line.toLowerCase().includes(query)) continue;
      const group = groups.get(pane.session_id) ?? { id: pane.session_id, label: pane.session, matches: [], total: 0 };
      groups.set(pane.session_id, group);
      group.total++;
      if (seen.has(line) || group.matches.length >= MAX_MATCHES) continue;
      seen.add(line);
      group.matches.push({ pane, index, line });
    }
  }
  return [...groups.values()].sort((a, b) => a.label.localeCompare(b.label));
}

const count = (n: number, noun: string) => `${n} ${noun}${n === 1 ? "" : noun.endsWith("h") ? "es" : "s"}`;

export default function SearchOutput() {
  const [text, setText] = useState("");
  const {
    data: panes = [],
    isLoading,
    error,
    revalidate,
  } = usePromise(readPanes, [], {
    onError: (error) => showError(error, "Couldn't Read the Rex Sessions", retry),
  });
  function retry(): void {
    revalidate();
  }
  // A read that failed with nothing from before isn't an empty search
  const failed = error && panes.length === 0;
  const query = text.trim().toLowerCase();
  const groups = useMemo(() => (query.length < MIN_QUERY ? [] : search(panes, query)), [panes, query]);

  const reload = (
    <Action
      title="Reload Scrollback"
      icon={Icon.ArrowClockwise}
      shortcut={Keyboard.Shortcut.Common.Refresh}
      onAction={revalidate}
    />
  );

  return (
    <List
      isLoading={isLoading}
      filtering={false}
      onSearchTextChange={setText}
      searchBarPlaceholder="Search commands and output in every Rex session"
      isShowingDetail={groups.length > 0}
      throttle
    >
      {failed && (
        <List.EmptyView
          icon={Icon.Warning}
          title="Couldn't Read the Rex Sessions"
          description={error.message}
          actions={
            <ActionPanel>
              {reload}
              <RunRexDoctorAction />
            </ActionPanel>
          }
        />
      )}
      {!failed && groups.length === 0 && (
        <List.EmptyView
          icon={Icon.MagnifyingGlass}
          title={query.length < MIN_QUERY ? "Search Rex Session Output" : "No Matches"}
          description={
            query.length < MIN_QUERY
              ? `Type at least ${MIN_QUERY} characters to search the scrollback of ${count(panes.length, "pane")}`
              : `Nothing in the scrollback of ${count(panes.length, "pane")} matches`
          }
          actions={<ActionPanel>{reload}</ActionPanel>}
        />
      )}
      {groups.map((group) => (
        <List.Section
          key={group.id}
          title={group.label}
          subtitle={
            group.total > group.matches.length
              ? `${group.matches.length} distinct of ${count(group.total, "match")}`
              : count(group.total, "match")
          }
        >
          {group.matches.map((match) => (
            <List.Item
              key={`${match.pane.block_id}:${match.index}`}
              icon={Icon.Terminal}
              title={match.line.trim()}
              accessories={[{ tag: `Tab ${match.pane.tab}` }]}
              detail={<List.Item.Detail markdown={context(match)} />}
              actions={
                <ActionPanel>
                  <Action
                    title="Go to Pane"
                    icon={Icon.ArrowRight}
                    onAction={() =>
                      reveal(group.label, "", {
                        session_id: match.pane.session_id,
                        window_id: match.pane.window_id,
                        block_id: match.pane.block_id,
                      })
                    }
                  />
                  <Action.CopyToClipboard
                    title="Copy Line"
                    content={match.line.trim()}
                    shortcut={Keyboard.Shortcut.Common.Copy}
                  />
                  {reload}
                </ActionPanel>
              }
            />
          ))}
        </List.Section>
      ))}
    </List>
  );
}
