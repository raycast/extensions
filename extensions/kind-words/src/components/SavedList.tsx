import { Action, ActionPanel, Icon, Keyboard, List } from "@raycast/api";
import { useMemo, useState } from "react";
import { prompts } from "../data/prompts.schema";
import { SendActions } from "../lib/actions";
import { formatSavedDate, newestFirst, SAVED_KIND_LABEL, savedMarkdown, savedText, useSaved } from "../lib/saved";
import { MOD } from "../lib/shortcuts";
import { markRecent, type SavedItem, type SavedKind } from "../lib/storage";
import { KindNoteForm } from "./KindNoteForm";
import { ReflectionForm } from "./ReflectionForm";

const KIND_ICON: Record<SavedKind, Icon> = {
  note: Icon.Envelope,
  compliment: Icon.Heart,
  reflection: Icon.Pencil,
  question: Icon.QuestionMarkCircle,
};

const FILTERS: { value: SavedKind; title: string }[] = [
  { value: "note", title: "Notes" },
  { value: "compliment", title: "Compliments" },
  { value: "reflection", title: "Reflections" },
  { value: "question", title: "Questions" },
];

/** A saved compliment that was just sent shouldn't be the next one Quick Compliment picks. */
async function markSent({ kind, sourceId }: SavedItem) {
  if (kind === "compliment" && sourceId) await markRecent("compliments", sourceId);
}

/** `navigationTitle` is for pushed uses; the Saved command already shows its own title. */
export function SavedList({ navigationTitle }: { navigationTitle?: string }) {
  const saved = useSaved();
  const [filter, setFilter] = useState<SavedKind | "all">("all");
  const items = useMemo(
    () => newestFirst(saved.items).filter((item) => filter === "all" || item.kind === filter),
    [saved.items, filter],
  );

  return (
    <List
      isLoading={saved.isLoading}
      isShowingDetail={items.length > 0}
      navigationTitle={navigationTitle}
      searchBarPlaceholder="Search saved"
      searchBarAccessory={
        <List.Dropdown tooltip="Show" value={filter} onChange={(value) => setFilter(value as SavedKind | "all")}>
          <List.Dropdown.Item title="Everything" value="all" />
          {FILTERS.map((f) => (
            <List.Dropdown.Item key={f.value} title={f.title} value={f.value} icon={KIND_ICON[f.value]} />
          ))}
        </List.Dropdown>
      }
    >
      {saved.error ? (
        <List.EmptyView
          icon={Icon.Warning}
          title="Couldn't load what you saved"
          description={saved.error.message}
          actions={
            <ActionPanel>
              <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={saved.reload} />
            </ActionPanel>
          }
        />
      ) : (
        <List.EmptyView
          icon={Icon.Bookmark}
          title={saved.items.length > 0 ? "Nothing matches" : "Nothing saved yet"}
          description={
            saved.items.length > 0
              ? "Try another word, or show everything."
              : `Press ${MOD}S on a compliment, a note, an answer or a question to keep it here.`
          }
          actions={
            filter !== "all" ? (
              <ActionPanel>
                <Action title="Show Everything" icon={Icon.List} onAction={() => setFilter("all")} />
              </ActionPanel>
            ) : undefined
          }
        />
      )}
      {items.map((item) => {
        const prompt = item.kind === "question" ? prompts.find((p) => p.id === item.sourceId) : undefined;
        return (
          <List.Item
            key={item.id}
            id={item.id}
            title={item.text.split(/\r?\n/).find((line) => line.trim()) ?? ""}
            icon={KIND_ICON[item.kind]}
            keywords={[SAVED_KIND_LABEL[item.kind], item.to ?? "", item.question ?? "", item.text]}
            detail={
              <List.Item.Detail
                markdown={savedMarkdown(item)}
                metadata={
                  <List.Item.Detail.Metadata>
                    <List.Item.Detail.Metadata.Label title="Type" text={SAVED_KIND_LABEL[item.kind]} />
                    {item.to && (
                      <List.Item.Detail.Metadata.Label title={item.kind === "note" ? "To" : "About"} text={item.to} />
                    )}
                    <List.Item.Detail.Metadata.Label title="Saved" text={formatSavedDate(item.savedAt)} />
                  </List.Item.Detail.Metadata>
                }
              />
            }
            actions={
              <ActionPanel>
                <ActionPanel.Section>
                  <SendActions text={savedText(item)} onSent={() => markSent(item)} />
                </ActionPanel.Section>
                <ActionPanel.Section>
                  {prompt && (
                    <Action.Push
                      title="Write an Answer"
                      icon={Icon.Pencil}
                      shortcut={Keyboard.Shortcut.Common.Edit}
                      target={<ReflectionForm prompt={prompt} />}
                    />
                  )}
                  {item.kind === "reflection" && item.to && (
                    <Action.Push
                      title="Write Them a Note"
                      icon={Icon.Envelope}
                      target={<KindNoteForm name={item.to} occasion="thanks" />}
                    />
                  )}
                  <Action
                    title="Remove from Saved"
                    icon={Icon.Trash}
                    style={Action.Style.Destructive}
                    shortcut={Keyboard.Shortcut.Common.Remove}
                    onAction={() => saved.remove(item)}
                  />
                </ActionPanel.Section>
              </ActionPanel>
            }
          />
        );
      })}
    </List>
  );
}
