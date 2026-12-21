import {
  Action,
  ActionPanel,
  Detail,
  getPreferenceValues,
  Icon,
  Keyboard,
  type LaunchProps,
  showToast,
  Toast,
} from "@raycast/api";
import { useEffect, useMemo, useState } from "react";
import { ComplimentForm } from "./components/ComplimentForm";
import { ComplimentActionsExtra, ComplimentList, TONE_COLOR } from "./components/ComplimentList";
import { SendActions } from "./lib/actions";
import { eligible, isAudience, SETTING_LABEL, TONE_LABEL, type ToneFilter } from "./lib/compliments";
import { pickFresh, remember } from "./lib/pick";
import { markdownText } from "./lib/saved";
import { getRecent, markRecent, useStored } from "./lib/storage";
import { addressTo } from "./lib/text";
import { useCompliments } from "./lib/useCompliments";
import { TONES, type Tone } from "./types";

const AUDIENCE_LABEL = { work: "work only", general: "work and general", all: "everyone" } as const;

const toneFilter = (raw: unknown): ToneFilter =>
  raw === "any" || (TONES as readonly unknown[]).includes(raw) ? (raw as Tone | "any") : "any";

export default function Command(props: LaunchProps<{ arguments: Arguments.RandomCompliment }>) {
  const name = props.arguments.name?.trim() || undefined;
  const prefs = getPreferenceValues<Preferences>();
  const audience = isAudience(prefs.audience) ? prefs.audience : "general";

  const state = useCompliments();
  const tone = useStored<ToneFilter>("filter:tone", "any", toneFilter);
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
    if (isLoading) return;
    if (currentId === undefined || !pool.some((c) => c.id === currentId)) {
      show(pickFresh(pool, recent, currentId)?.id);
    }
  }, [isLoading, pool]);

  function next() {
    return show(pickFresh(pool, recent, currentId)?.id);
  }

  async function changeTone(value: ToneFilter) {
    await tone.update(() => value);
  }

  async function hideCurrent() {
    if (!current) return;
    const id = current.id;
    await state.toggleHidden(id);
    await showToast({
      style: Toast.Style.Success,
      title: "Hidden",
      message: "It won't come up again.",
      primaryAction: { title: "Undo", onAction: () => state.toggleHidden(id) },
    });
  }

  const toneMenu = (
    <ActionPanel.Submenu
      title="Filter by Tone"
      icon={Icon.Filter}
      shortcut={{
        macOS: { modifiers: ["cmd", "shift"], key: "t" },
        Windows: { modifiers: ["ctrl", "shift"], key: "t" },
      }}
    >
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
      shortcut={{ macOS: { modifiers: ["cmd"], key: "b" }, Windows: { modifiers: ["ctrl"], key: "b" } }}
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

  if (!isLoading && pool.length === 0) {
    const toneWord = tone.value === "any" ? "" : `${TONE_LABEL[tone.value].toLowerCase()} `;
    return (
      <Detail
        markdown={`## Nothing to show\n\nYou've hidden every ${toneWord}compliment for your **Compliments For** preference (${AUDIENCE_LABEL[audience]}). Unhide some, or add your own.`}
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

  const text = current ? addressTo(name, current.text) : "";
  const isSaved = current ? state.isSaved(current) : false;

  return (
    <Detail
      isLoading={isLoading}
      markdown={current ? `# ${markdownText(text)}` : ""}
      metadata={
        current && (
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
              text={`${pool.length} compliments${tone.value === "any" ? "" : `, ${TONE_LABEL[tone.value].toLowerCase()} only`}`}
            />
          </Detail.Metadata>
        )
      }
      actions={
        current && (
          <ActionPanel>
            <ActionPanel.Section>
              <SendActions text={text} />
              <Action
                title="Next Compliment"
                icon={Icon.Shuffle}
                shortcut={Keyboard.Shortcut.Common.Refresh}
                onAction={() => next()}
              />
            </ActionPanel.Section>
            <ActionPanel.Section>
              <ComplimentActionsExtra item={current} state={state} onHide={hideCurrent} />
              {toneMenu}
              {browse}
              {add}
            </ActionPanel.Section>
          </ActionPanel>
        )
      }
    />
  );
}
