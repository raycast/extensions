import { Icon, List } from "@raycast/api";
import { useCachedState } from "@raycast/utils";
import { format } from "date-fns";
import { useEffect, useMemo, useState } from "react";
import { useStore } from "../hooks/useStore";
import { DATE_FORMAT, detailMarkdown, filterNotes, groupNotes, sortNotes, sortTitles } from "../lib/listing";
import type { Sort } from "../lib/listing";
import type { Note } from "../lib/types";
import { wordCountOf } from "../lib/words";
import { getIcon, getTintColor, isMacOS } from "../utils/utils";
import Actions from "./actions";
import type { ViewControls } from "./actions";

const NoteItem = ({
  id,
  note,
  tagColors,
  showInfo,
  controls,
  filteredTag,
  onFilterTag,
}: {
  id: string;
  note: Note;
  /** The tags of the tag list with their colors. */
  tagColors: Map<string, string>;
  showInfo: boolean;
  controls: ViewControls;
  /** The tag the list is narrowed to, or "" for all notes. */
  filteredTag: string;
  onFilterTag: (tag: string) => void;
}) => (
  <List.Item
    id={id}
    title={note.title}
    icon={getIcon(note.icon)}
    detail={
      <List.Item.Detail
        markdown={detailMarkdown(note)}
        metadata={
          showInfo ? (
            <List.Item.Detail.Metadata>
              {note.tags.length > 0 && (
                <List.Item.Detail.Metadata.TagList title="Tags">
                  {note.tags.map((tag, index) => (
                    <List.Item.Detail.Metadata.TagList.Item
                      key={`${index}:${tag}`}
                      text={tag}
                      color={getTintColor(tagColors.get(tag))}
                      // A click narrows the list to the tag, a click on that tag again widens it.
                      // Only for tags of the tag list: the filter in the search bar holds no others.
                      onAction={tagColors.has(tag) ? () => onFilterTag(tag === filteredTag ? "" : tag) : undefined}
                    />
                  ))}
                </List.Item.Detail.Metadata.TagList>
              )}
              <List.Item.Detail.Metadata.Label title="Word Count" text={`${wordCountOf(note)}`} />
              <List.Item.Detail.Metadata.Label
                title="Created At"
                text={format(new Date(note.createdAt), DATE_FORMAT)}
              />
              <List.Item.Detail.Metadata.Label
                title="Updated At"
                text={format(new Date(note.updatedAt), DATE_FORMAT)}
              />
            </List.Item.Detail.Metadata>
          ) : undefined
        }
      />
    }
    actions={<Actions note={note} {...controls} />}
    accessories={[
      {
        date: new Date(note.updatedAt),
        tooltip: `Last updated ${format(new Date(note.updatedAt), DATE_FORMAT)}`,
      },
    ]}
  />
);

export default function NotesList({
  sText,
  sTag,
  selectedNoteId,
}: {
  sText?: string;
  sTag?: string;
  /** The note to select when the list opens, as a quicklink to a note asks for. */
  selectedNoteId?: string;
}) {
  const { notes, tags } = useStore();
  const [menu, setMenu] = useCachedState("menu", false);
  const [storedSort, setSort] = useCachedState<Sort>("sort", "updated");
  const sort: Sort = storedSort in sortTitles ? storedSort : "updated";

  const [searchText, setSearchText] = useState(sText ?? "");
  const [searchTag, setSearchTag] = useState(sTag ?? "");
  // A quicklink asks for a note to be selected. The list is asked for it only if the note is
  // there, and only until it is selected or a moment has passed: from then on the selection
  // is the user's, whatever redraws the list.
  const [selecting, setSelecting] = useState(() =>
    notes.some((note) => note.id === selectedNoteId) ? selectedNoteId : undefined,
  );
  useEffect(() => {
    if (!selecting) {
      return;
    }
    const timer = setTimeout(() => setSelecting(undefined), 2000);
    return () => clearTimeout(timer);
  }, [selecting]);

  const sections = useMemo(() => {
    const listed = new Set<string>();
    return groupNotes(sortNotes(filterNotes(notes, searchText, searchTag), sort), tags, sort).map((section) => ({
      ...section,
      // A note is listed once per tag when sorting by tags; every row still needs an id of its own
      rows: section.notes.map((note) => {
        const id = listed.has(note.id) ? `${section.key}:${note.id}` : note.id;
        listed.add(note.id);
        return { id, note };
      }),
    }));
  }, [notes, tags, searchText, searchTag, sort]);

  const tagColors = useMemo(() => new Map(tags.map((tag) => [tag.name, tag.color])), [tags]);

  const controls: ViewControls = {
    tags,
    sort,
    onSort: setSort,
    onToggleInfo: () => setMenu((shown) => !shown),
  };

  return (
    <List
      searchBarPlaceholder="Search for a Note"
      filtering={false}
      isShowingDetail={notes.length > 0}
      onSearchTextChange={setSearchText}
      searchText={searchText}
      selectedItemId={selecting}
      onSelectionChange={selecting ? (id) => id === selecting && setSelecting(undefined) : undefined}
      searchBarAccessory={
        tags.length > 0 ? (
          <List.Dropdown onChange={setSearchTag} storeValue={false} value={searchTag} placeholder="Tags" tooltip="Tags">
            <List.Dropdown.Item title="All Notes" value="" icon={Icon.BulletPoints} />
            {tags.map((tag, index) => (
              <List.Dropdown.Item
                key={`${index}:${tag.name}`}
                title={tag.name}
                value={tag.name}
                icon={{ source: "dot.png", tintColor: getTintColor(tag.color) }}
              />
            ))}
          </List.Dropdown>
        ) : undefined
      }
    >
      {sections.length === 0 ? (
        notes.length === 0 ? (
          <List.EmptyView
            title={`${isMacOS ? "⌘ + N" : "Ctrl + N"} to create a new note`}
            actions={<Actions {...controls} />}
          />
        ) : (
          <List.EmptyView
            title="No Matching Notes"
            description="Try another search or another tag"
            actions={<Actions {...controls} />}
          />
        )
      ) : (
        sections.map((section) => (
          <List.Section key={section.key} title={section.title} subtitle={section.subtitle}>
            {section.rows.map(({ id, note }) => (
              <NoteItem
                key={id}
                id={id}
                note={note}
                tagColors={tagColors}
                showInfo={menu}
                controls={controls}
                filteredTag={searchTag}
                onFilterTag={setSearchTag}
              />
            ))}
          </List.Section>
        ))
      )}
    </List>
  );
}
