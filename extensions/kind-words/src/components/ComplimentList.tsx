import { Action, ActionPanel, Color, Icon, Keyboard, List } from "@raycast/api";
import { useMemo, useState } from "react";
import { SendActions } from "../lib/actions";
import { SETTING_LABEL, TONE_LABEL, type ComplimentItem } from "../lib/compliments";
import { MOD, SHORTCUT } from "../lib/shortcuts";
import { markRecent } from "../lib/storage";
import { addressTo } from "../lib/text";
import type { ComplimentsState } from "../lib/useCompliments";
import { useCompliments } from "../lib/useCompliments";
import { ComplimentForm } from "./ComplimentForm";
import type { Tone } from "../types";

export const TONE_COLOR: Record<Tone, Color> = { warm: Color.Orange, playful: Color.Purple, sincere: Color.Blue };

type Filter = "all" | "saved" | "yours" | "hidden" | Tone;

export function ComplimentActionsExtra({ item, state }: { item: ComplimentItem; state: ComplimentsState }) {
  const isSaved = state.isSaved(item);
  const isHidden = state.hidden.includes(item.id);
  return (
    <>
      <Action
        title={isSaved ? "Remove from Saved" : "Save Compliment"}
        icon={isSaved ? Icon.MinusCircle : Icon.Bookmark}
        shortcut={Keyboard.Shortcut.Common.Save}
        onAction={() => state.toggleSaved(item)}
      />
      {item.custom && (
        <Action.Push
          title="Edit Compliment"
          icon={Icon.Pencil}
          shortcut={Keyboard.Shortcut.Common.Edit}
          target={<ComplimentForm existing={item} onSave={state.saveCustom} />}
        />
      )}
      {item.custom ? (
        <Action
          title="Delete Compliment"
          icon={Icon.Trash}
          style={Action.Style.Destructive}
          shortcut={Keyboard.Shortcut.Common.Remove}
          onAction={() => state.deleteCustom(item)}
        />
      ) : (
        <Action
          title={isHidden ? "Unhide Compliment" : "Hide Compliment"}
          icon={isHidden ? Icon.Eye : Icon.EyeDisabled}
          shortcut={SHORTCUT.hide}
          onAction={() => state.setHidden(item.id, !isHidden)}
        />
      )}
    </>
  );
}

/** Every compliment, full width so nothing truncates, with saved ones and the user's own at the top. */
export function ComplimentList({ name, initialFilter = "all" }: { name?: string; initialFilter?: Filter }) {
  const state = useCompliments();
  const [filter, setFilter] = useState<Filter>(initialFilter);

  const sections = useMemo(() => {
    if (state.isLoading || state.error) return [];
    const hidden = new Set(state.hidden);
    const visible = state.all.filter((c) => (filter === "hidden" ? hidden.has(c.id) : !hidden.has(c.id)));
    const filtered = visible.filter((c) => {
      if (filter === "saved") return state.savedIds.has(c.id);
      if (filter === "yours") return c.custom;
      if (filter === "warm" || filter === "playful" || filter === "sincere") return c.tone === filter;
      return true;
    });
    const saved = filtered.filter((c) => state.savedIds.has(c.id));
    const rest = filtered.filter((c) => !state.savedIds.has(c.id));
    const retired = ["all", "saved", "hidden"].includes(filter)
      ? state.retired.filter((s) => hidden.has(s.sourceId ?? "") === (filter === "hidden"))
      : [];
    return [
      { title: "Saved", items: saved, retired },
      { title: "Yours", items: rest.filter((c) => c.custom) },
      { title: "Work", items: rest.filter((c) => !c.custom && c.setting === "work") },
      { title: "General", items: rest.filter((c) => !c.custom && c.setting === "anyone") },
      { title: "Close", items: rest.filter((c) => !c.custom && c.setting === "close") },
    ]
      .map((s) => ({ retired: [], ...s }))
      .filter((s) => s.items.length + s.retired.length > 0);
  }, [state.isLoading, state.error, state.all, state.savedIds, state.retired, state.hidden, filter]);

  if (state.isLoading) return <List isLoading navigationTitle="All Compliments" />;
  if (state.error) {
    return (
      <List navigationTitle="All Compliments">
        <List.EmptyView
          icon={Icon.Warning}
          title="Couldn't load compliments"
          description={state.error.message}
          actions={
            <ActionPanel>
              <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={state.reload} />
            </ActionPanel>
          }
        />
      </List>
    );
  }

  const addAction = (
    <Action.Push
      title="Add Your Own Compliment"
      icon={Icon.Plus}
      shortcut={Keyboard.Shortcut.Common.New}
      target={<ComplimentForm onSave={state.saveCustom} />}
    />
  );

  return (
    <List
      navigationTitle="All Compliments"
      searchBarPlaceholder="Search compliments"
      searchBarAccessory={
        <List.Dropdown tooltip="Show" value={filter} onChange={(v) => setFilter(v as Filter)}>
          <List.Dropdown.Item title="All Compliments" value="all" />
          <List.Dropdown.Item title="Saved" value="saved" icon={Icon.Bookmark} />
          <List.Dropdown.Item title="Yours" value="yours" icon={Icon.Person} />
          <List.Dropdown.Section title="Tone">
            <List.Dropdown.Item title="Warm" value="warm" />
            <List.Dropdown.Item title="Playful" value="playful" />
            <List.Dropdown.Item title="Sincere" value="sincere" />
          </List.Dropdown.Section>
          <List.Dropdown.Item title="Hidden" value="hidden" icon={Icon.EyeDisabled} />
        </List.Dropdown>
      }
    >
      <List.EmptyView
        icon={filter === "saved" ? Icon.Bookmark : Icon.Heart}
        title={
          sections.length
            ? "Nothing matches"
            : filter === "saved"
              ? "Nothing saved yet"
              : filter === "yours"
                ? "You haven't added any"
                : "Nothing here"
        }
        description={
          sections.length
            ? "Try another word or filter."
            : filter === "saved"
              ? `Press ${MOD}S on a compliment to save it.`
              : filter === "yours"
                ? "Add the compliments you find yourself sending."
                : "Try a different search or filter."
        }
        actions={<ActionPanel>{addAction}</ActionPanel>}
      />
      {sections.map((section) => (
        <List.Section
          key={section.title}
          title={section.title}
          subtitle={String(section.items.length + section.retired.length)}
        >
          {section.items.map((c) => {
            const text = addressTo(name, c.text);
            return (
              <List.Item
                key={c.id}
                id={c.id}
                title={text}
                keywords={[c.tone, SETTING_LABEL[c.setting], c.custom ? "yours" : "library"]}
                accessories={[
                  ...(state.savedIds.has(c.id) ? [{ icon: Icon.Bookmark, tooltip: "Saved" }] : []),
                  { tag: { value: TONE_LABEL[c.tone], color: TONE_COLOR[c.tone] } },
                ]}
                actions={
                  <ActionPanel>
                    <ActionPanel.Section>
                      <SendActions text={text} onSent={() => markRecent("compliments", c.id)} />
                    </ActionPanel.Section>
                    <ActionPanel.Section>
                      <ComplimentActionsExtra item={c} state={state} />
                      {addAction}
                    </ActionPanel.Section>
                  </ActionPanel>
                }
              />
            );
          })}
          {section.retired.map((item) => {
            const { sourceId } = item;
            const text = addressTo(name, item.text);
            return (
              <List.Item
                key={item.id}
                id={item.id}
                title={text}
                accessories={[{ icon: Icon.Bookmark, tooltip: "Saved" }]}
                actions={
                  <ActionPanel>
                    <ActionPanel.Section>
                      <SendActions text={text} />
                    </ActionPanel.Section>
                    <ActionPanel.Section>
                      <Action
                        title="Remove from Saved"
                        icon={Icon.Trash}
                        style={Action.Style.Destructive}
                        shortcut={Keyboard.Shortcut.Common.Remove}
                        onAction={() => state.removeSaved(item)}
                      />
                      {filter === "hidden" && sourceId && (
                        <Action
                          title="Unhide Compliment"
                          icon={Icon.Eye}
                          shortcut={SHORTCUT.hide}
                          onAction={() => state.setHidden(sourceId, false)}
                        />
                      )}
                      {addAction}
                    </ActionPanel.Section>
                  </ActionPanel>
                }
              />
            );
          })}
        </List.Section>
      ))}
    </List>
  );
}
