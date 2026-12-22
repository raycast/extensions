import { Action, ActionPanel, Detail, getPreferenceValues, Icon, Keyboard, type LaunchProps } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { useEffect, useMemo, useState } from "react";
import { ComplimentForm } from "./components/ComplimentForm";
import { ComplimentActionsExtra, ComplimentList, TONE_COLOR } from "./components/ComplimentList";
import { SendActions } from "./lib/actions";
import { eligible, isAudience, SETTING_LABEL, TONE_LABEL, type ToneFilter } from "./lib/compliments";
import { pickFresh, remember } from "./lib/pick";
import { markdownText } from "./lib/saved";
import { SHORTCUT } from "./lib/shortcuts";
import { getRecent, KEYS, markRecent, useStored } from "./lib/storage";
import { addressTo } from "./lib/text";
import { useCompliments } from "./lib/useCompliments";
import { TONES, type Tone } from "./types";

const AUDIENCE_LABEL = { work: "work only", general: "work and general", all: "everyone" } as const;

const toneFilter = (raw: unknown): ToneFilter =>
  raw === "any" || (TONES as readonly unknown[]).includes(raw) ? (raw as Tone | "any") : "any";

export default function Command(props: LaunchProps<{ arguments: Arguments.RandomCompliment }>) {
  const name = props.arguments.name?.trim() || undefined;
  const prefs = getPreferenceValues<Preferences>();
  const audience = isAudience(prefs.audience) ? prefs.audience : "work";

  const state = useCompliments();
  const tone = useStored<ToneFilter>(KEYS.tone, "any", toneFilter);
  const [recent, setRecent] = useState<string[] | undefined>();
  const [currentId, setCurrentId] = useState<string | undefined>();

  useEffect(() => {
    getRecent("compliments").then(setRecent);
  }, []);

  const pool = useMemo(
    () => eligible(state.all, { audience, tone: tone.value, hidden: state.hidden }),
    [state.all, audience, tone.value, state.hidden],
  );
  const isLoading = state.isLoading || tone.isLoading || recent === undefined;
  const error = state.error ?? tone.error;
  const current = pool.find((c) => c.id === currentId);

  function show(id: string | undefined) {
    setCurrentId(id);
    if (!id) return;
    setRecent((list) => remember(list ?? [], id));
    markRecent("compliments", id).catch(() => undefined);
  }

  // Picks the first card once history, filters and hidden lines have loaded, and picks again whenever the
  // card on screen stops being eligible (hidden, deleted, filtered out). A card that's still eligible stays put.
  useEffect(() => {
    if (isLoading || error) return;
    if (currentId === undefined || !pool.some((c) => c.id === currentId)) {
      show(pickFresh(pool, recent, currentId)?.id);
    }
  }, [isLoading, error, pool]);

  function next() {
    return show(pickFresh(pool, recent, currentId)?.id);
  }

  async function changeTone(value: ToneFilter) {
    try {
      await tone.update(() => value);
    } catch (error) {
      await showFailureToast(error, { title: "Couldn't change the tone" });
    }
  }

  if (isLoading) return <Detail isLoading />;
  if (error) {
    return (
      <Detail
        markdown={`## Couldn't load compliments\n\n${markdownText(error.message)}`}
        actions={
          <ActionPanel>
            <Action
              title="Try Again"
              icon={Icon.ArrowClockwise}
              onAction={() => {
                state.reload();
                tone.reload();
              }}
            />
          </ActionPanel>
        }
      />
    );
  }

  const toneMenu = (
    <ActionPanel.Submenu title="Filter by Tone" icon={Icon.Filter} shortcut={SHORTCUT.filterTone}>
      <Action
        title="Any Tone"
        icon={tone.value === "any" ? Icon.Checkmark : undefined}
        onAction={() => changeTone("any")}
      />
      {TONES.map((t) => (
        <Action
          key={t}
          title={TONE_LABEL[t]}
          icon={tone.value === t ? Icon.Checkmark : undefined}
          onAction={() => changeTone(t)}
        />
      ))}
    </ActionPanel.Submenu>
  );

  const browse = (
    <Action.Push
      title="Browse All Compliments"
      icon={Icon.List}
      shortcut={SHORTCUT.browse}
      target={<ComplimentList name={name} />}
    />
  );
  const add = (
    <Action.Push
      title="Add Your Own Compliment"
      icon={Icon.Plus}
      shortcut={Keyboard.Shortcut.Common.New}
      target={<ComplimentForm onSave={state.saveCustom} />}
    />
  );

  if (pool.length === 0) {
    const toneWord = tone.value === "any" ? "" : `${TONE_LABEL[tone.value].toLowerCase()} `;
    return (
      <Detail
        markdown={`## Nothing to show\n\nNo ${toneWord}compliments match **Compliments For** (${AUDIENCE_LABEL[audience]}). Unhide some, or add your own.`}
        actions={
          <ActionPanel>
            <Action.Push
              title="Show Hidden Compliments"
              icon={Icon.EyeDisabled}
              target={<ComplimentList name={name} initialFilter="hidden" />}
            />
            {tone.value !== "any" && (
              <Action title="Show Any Tone" icon={Icon.Filter} onAction={() => changeTone("any")} />
            )}
            {add}
          </ActionPanel>
        }
      />
    );
  }

  if (!current) return <Detail isLoading />;
  const text = addressTo(name, current.text);
  const isSaved = state.isSaved(current);

  return (
    <Detail
      markdown={`# ${markdownText(text)}`}
      metadata={
        <Detail.Metadata>
          <Detail.Metadata.TagList title="Tone">
            <Detail.Metadata.TagList.Item text={TONE_LABEL[current.tone]} color={TONE_COLOR[current.tone]} />
          </Detail.Metadata.TagList>
          <Detail.Metadata.Label title="For" text={SETTING_LABEL[current.setting]} />
          {current.custom && <Detail.Metadata.Label title="Source" text="Written by you" icon={Icon.Person} />}
          {isSaved && <Detail.Metadata.Label title="Saved" icon={Icon.Bookmark} />}
          <Detail.Metadata.Separator />
          <Detail.Metadata.Label
            title="Drawing from"
            text={`${pool.length} compliment${pool.length === 1 ? "" : "s"}${tone.value === "any" ? "" : `, ${TONE_LABEL[tone.value].toLowerCase()} only`}`}
          />
        </Detail.Metadata>
      }
      actions={
        <ActionPanel>
          <ActionPanel.Section>
            <SendActions text={text} />
            <Action title="Next Compliment" icon={Icon.Shuffle} shortcut={SHORTCUT.next} onAction={() => next()} />
          </ActionPanel.Section>
          <ActionPanel.Section>
            <ComplimentActionsExtra item={current} state={state} />
            {toneMenu}
            {browse}
            {add}
          </ActionPanel.Section>
        </ActionPanel>
      }
    />
  );
}
