import { Action, ActionPanel, getPreferenceValues, type Keyboard, List } from "@raycast/api";
import { useEffect, useRef, useState } from "react";
import { Failure } from "./failure.tsx";
import { type Choice, choicesFor, startOf } from "./lib/choices.ts";
import { unlearn } from "./lib/dictionary.ts";
import { marked, markedBar, unmarked } from "./lib/direction.ts";
import { barText, commit, type Draft, edit, EMPTY, sentence, shownText, typed, undo } from "./lib/draft.ts";
import { useGive } from "./lib/give.ts";
import { showFailure } from "./lib/toast.ts";
import { loadYomli, type Yomli } from "./lib/yomli.ts";
import { PolishView } from "./polish-view.tsx";

interface State {
  yomli?: Yomli;
  /** Why the picks could not be loaded. */
  failure?: string;
  draft: Draft;
  /** What the search bar shows; until the picks are loaded, what was typed. */
  text: string;
  /** For one render, no row is asked for, so that Raycast takes the next request as a new one. */
  retry?: boolean;
}

export default function Command() {
  const { spaceCommits, candidateCount, showShortcuts, dialect, ollamaModel } =
    getPreferenceValues<Preferences.Yamli>();
  const model = ollamaModel?.trim();
  const limit = Number(candidateCount);

  // Events can follow each other before a render, so they read the ref.
  const latest = useRef<State>({ draft: EMPTY, text: "" });
  const [state, setState] = useState(latest.current);
  const update = (change: Partial<State>): void => {
    latest.current = { ...latest.current, ...change };
    setState(latest.current);
  };
  /** Whether Raycast has selected the row that a new word starts on. */
  const started = useRef(false);
  const show = (draft: Draft, text = markedBar(barText(draft))): void => {
    if (draft.source !== latest.current.draft.source) started.current = false;
    update({ draft, text });
  };

  const read = ({ engine }: Yomli, draft: Draft, reported: string): void => {
    const next = edit(draft, unmarked(reported), (word) => {
      if (!spaceCommits) return word;
      const choices = choicesFor(engine, word, limit);
      return choices[startOf(choices)]!.text;
    });
    show(next, shownText(next, reported, latest.current.text));
  };

  const load = (): void => {
    loadYomli().then(
      (yomli) => {
        update({ yomli });
        read(yomli, EMPTY, latest.current.text);
        if (yomli.unreadable() === undefined) return;
        const message = "New picks are not kept. Open Yomli Dictionary to fix this.";
        return showFailure("Could Not Read Your Words", message);
      },
      (error: unknown) => {
        update({ failure: error instanceof Error ? error.message : String(error) });
        return showFailure("Could Not Open Yomli", error, loadAgain);
      },
    );
  };
  useEffect(load, []);
  const loadAgain = (): void => {
    // A second ↵ before the next render would load twice.
    if (latest.current.failure === undefined) return;
    update({ failure: undefined });
    load();
  };

  const onSearchTextChange = (text: string): void => {
    const { yomli, draft } = latest.current;
    if (yomli) read(yomli, draft, text);
    else update({ text });
  };

  const save = async (): Promise<void> => {
    await latest.current.yomli?.saved().catch((error: unknown) => {
      return showFailure("Could Not Save Your Pick", error);
    });
  };

  /** Writes choice `index` of the current word, if there is one, and returns the draft. */
  const write = (index: number): Draft => {
    const { yomli, draft } = latest.current;
    if (!yomli || !draft.current) return draft;
    const choice = choicesFor(yomli.engine, draft.source, limit)[index];
    if (!choice) return draft;
    const next = commit(draft, choice.text, choice.pick);
    // A word opened again trades its old pick for the new one.
    if (draft.taught) unlearn(yomli.engine, draft.taught.latin, draft.taught.arabic);
    if (choice.pick) yomli.engine.pick(choice.pick.latin, choice.pick.arabic);
    show(next);
    if (draft.taught || choice.pick) void save();
    return next;
  };

  const undoWord = async (): Promise<void> => {
    const { yomli, draft } = latest.current;
    const { draft: next, undone } = undo(draft);
    const taught = yomli && (draft.current ? draft.taught : undone?.taught);
    if (taught) unlearn(yomli.engine, taught.latin, taught.arabic);
    show(next);
    if (taught) await save();
  };

  const give = useGive();

  /** Writes choice `index` and returns the sentence, with the pick saved. */
  const finish = async (index: number): Promise<string> => {
    const next = write(index);
    await save();
    return yomli ? sentence(yomli.engine, next) : "";
  };
  const paste = (index: number): Promise<void> => give.paste(() => finish(index));
  const copy = (index: number): Promise<void> => give.copy(() => finish(index));

  const { yomli, failure, draft, text, retry } = state;
  const choices = yomli && draft.current ? choicesFor(yomli.engine, draft.source, limit) : [];
  const written = yomli && !draft.current ? sentence(yomli.engine, draft) : "";
  const start = startOf(choices);
  // New ids for each word, so that the selection goes back to the first Arabic choice.
  const id = (index: number): string => `${draft.source}:${index}`;
  /** The word as typed has ⌘0, so ⌘1 is always the first choice below it. */
  const digit = (index: number): string => String(choices[0]?.typed ? index : index + 1);

  // When words change fast, Raycast can select the top row in place of the one asked for. Only its
  // first report for a word can be that; later ones are the user's.
  const onSelectionChange = (selected: string | null): void => {
    if (started.current || !choices.some((_, index) => id(index) === selected)) return;
    if (selected === id(start)) started.current = true;
    else update({ retry: true });
  };
  useEffect(() => {
    if (retry) update({ retry: false });
  }, [retry]);

  const pasteAction = (index: number) => <Action title="Paste Sentence" onAction={() => paste(index)} />;
  const copyAction = (index: number) => (
    <Action title="Copy Sentence" shortcut={{ modifiers: ["cmd"], key: "c" }} onAction={() => copy(index)} />
  );
  const otherActions = ({ engine }: Yomli, index: number) => (
    <>
      <Action title="Undo Last Word" shortcut={{ modifiers: ["cmd"], key: "z" }} onAction={undoWord} />
      {model && (
        <Action.Push
          title="Polish with Local AI"
          shortcut={{ modifiers: ["cmd", "shift"], key: "a" }}
          target={
            <PolishView
              arabic={sentence(engine, draft, choices[index]?.text)}
              typed={typed(draft)}
              dialect={dialect}
              model={model}
            />
          }
        />
      )}
    </>
  );

  const subtitle = ({ text, source }: Choice): string | undefined => {
    if (source === "learned") return "Learned";
    return text === draft.source ? "As typed" : undefined;
  };

  return (
    <List
      filtering={false}
      isLoading={!yomli && failure === undefined}
      searchText={text}
      searchBarPlaceholder="Type Arabic with Latin letters…"
      onSearchTextChange={onSearchTextChange}
      selectedItemId={choices.length > 0 && !retry ? id(start) : undefined}
      onSelectionChange={onSelectionChange}
    >
      {yomli && choices.length > 0 ? (
        <List.Section title={marked(sentence(yomli.engine, draft, choices[start]!.text))}>
          {choices.map((choice, index) => (
            <List.Item
              key={id(index)}
              id={id(index)}
              title={choice.text}
              subtitle={subtitle(choice)}
              accessories={showShortcuts ? [{ text: `⌘${digit(index)}` }] : []}
              actions={
                <ActionPanel>
                  {/* Raycast gives ↵ to the first action and ⌘↵ to the second. */}
                  <Action title="Write This Word" onAction={() => write(index)} />
                  {pasteAction(index)}
                  {copyAction(index)}
                  {otherActions(yomli, index)}
                  <ActionPanel.Section>
                    {choices.map(({ typed }, other) => (
                      <Action
                        key={other}
                        title={typed ? "Write as Typed" : `Write Choice ${digit(other)}`}
                        shortcut={{
                          modifiers: ["cmd"],
                          key: digit(other) as Keyboard.KeyEquivalent,
                        }}
                        onAction={() => write(other)}
                      />
                    ))}
                  </ActionPanel.Section>
                </ActionPanel>
              }
            />
          ))}
        </List.Section>
      ) : yomli && written ? (
        <List.Item
          title={marked(written)}
          subtitle="↵ to copy, ⌘↵ to paste"
          actions={
            <ActionPanel>
              {copyAction(0)}
              {pasteAction(0)}
              {otherActions(yomli, 0)}
            </ActionPanel>
          }
        />
      ) : failure !== undefined ? (
        <Failure title="Could Not Load Your Words" message={failure} retry={loadAgain} />
      ) : (
        <List.EmptyView
          title="Type Arabic with Latin Letters"
          description="For example: ezayak, 7abibi, sabah el5eir"
        />
      )}
    </List>
  );
}
