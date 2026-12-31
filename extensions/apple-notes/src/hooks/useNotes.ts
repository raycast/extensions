import { useSQL } from "@raycast/utils";
import { useMemo } from "react";

import { getOpenNoteURL, NOTES_DB, Backlink, Link, NoteItem, Tag } from "../helpers";

export type { NoteItem } from "../helpers";

const query = `
    SELECT
        'x-coredata://' || zmd.z_uuid || '/ICNote/p' || note.z_pk AS id,
        note.z_pk AS pk,
        note.ztitle1 AS title,
        folder.ztitle2 AS folder,
        datetime(note.zmodificationdate1 + 978307200, 'unixepoch') AS modifiedAt,
        note.zsnippet AS snippet,
        acc.zname AS account,
        note.zidentifier AS UUID,
        (note.zispasswordprotected = 1) as locked,
        (note.zispinned = 1) as pinned,
        (note.zhaschecklist = 1) as checklist,
        (note.zhaschecklistinprogress = 1) as checklistInProgress
    FROM 
        ziccloudsyncingobject AS note
    INNER JOIN ziccloudsyncingobject AS folder 
        ON note.zfolder = folder.z_pk
    LEFT JOIN ziccloudsyncingobject AS acc 
        ON note.zaccount4 = acc.z_pk
    LEFT JOIN z_metadata AS zmd ON 1=1
    WHERE
        note.ztitle1 IS NOT NULL AND
        note.zmodificationdate1 IS NOT NULL AND
        note.z_pk IS NOT NULL AND
        note.zmarkedfordeletion != 1 AND
        folder.zmarkedfordeletion != 1
    ORDER BY
        note.zmodificationdate1 DESC
`;

const invitationQuery = `
    SELECT
        inv.zshareurl AS invitationLink,
        'x-coredata://' || zmd.z_uuid || '/ICNote/p' || note.z_pk AS noteId
    FROM
        ziccloudsyncingobject AS note
    INNER JOIN zicinvitation AS inv 
        ON note.zinvitation = inv.z_pk
    LEFT JOIN z_metadata AS zmd ON 1=1
    WHERE
        note.zmarkedfordeletion != 1
`;

const linksQuery = `
    SELECT
      note.z_pk AS notePk,
      link.zidentifier AS id,
      link.ZALTTEXT as text,
      link.ZTOKENCONTENTIDENTIFIER as url
    FROM
      ziccloudsyncingobject AS note
    JOIN ziccloudsyncingobject AS link ON note.z_pk = link.ZNOTE1
    WHERE
      link.ZTYPEUTI1 = 'com.apple.notes.inlinetextattachment.link'
`;

const tagsQuery = `
    SELECT
      note.z_pk AS notePk,
      link.zidentifier AS id,
      link.ZALTTEXT as text
    FROM
      ziccloudsyncingobject AS note
    JOIN ziccloudsyncingobject AS link ON note.z_pk = link.ZNOTE1
    WHERE
      link.ZTYPEUTI1 = 'com.apple.notes.inlinetextattachment.hashtag'
`;

function partition<T>(array: T[], predicate: (item: T) => boolean): [T[], T[]] {
  const pass: T[] = [];
  const fail: T[] = [];
  for (const item of array) {
    (predicate(item) ? pass : fail).push(item);
  }
  return [pass, fail];
}

function groupByNotePk<T extends { notePk: number }>(items: T[] | undefined): Map<number, T[]> {
  const map = new Map<number, T[]>();
  items?.forEach((item) => {
    const group = map.get(item.notePk);
    if (group) {
      group.push(item);
    } else {
      map.set(item.notePk, [item]);
    }
  });
  return map;
}

export const useNotes = () => {
  const { data, ...rest } = useSQL<NoteItem>(NOTES_DB, query, {
    permissionPriming: "This is required to search your Apple Notes.",
  });

  // Split the query into two to avoid a SQL error if the zcinivitation table doesn't exist
  const { data: invitations } = useSQL<{ invitationLink: string | null; noteId: string }>(NOTES_DB, invitationQuery, {
    execute: data && data.length > 0,
    onError() {
      // Silently fail if the table doesn't exist
    },
  });

  const { data: links } = useSQL<Link>(NOTES_DB, linksQuery, {
    execute: data && data.length > 0,
  });

  const { data: tags } = useSQL<Tag>(NOTES_DB, tagsQuery, {
    execute: data && data.length > 0,
  });

  // Memoized and indexed by note so that large libraries (thousands of notes) aren't re-processed
  // with quadratic lookups on every render, which can exhaust the extension's memory.
  const notesData = useMemo(() => {
    const alreadyFound: { [key: string]: boolean } = {};
    const notes =
      data
        ?.filter((x) => {
          const found = alreadyFound[x.id];
          if (!found) alreadyFound[x.id] = true;
          return !found;
        })
        .sort((a, b) => (a.modifiedAt && b.modifiedAt && a.modifiedAt < b.modifiedAt ? 1 : -1)) ?? [];

    const notesByPk = new Map(notes.map((note) => [note.pk, note]));
    const invitationsByNoteId = new Map(invitations?.map((inv) => [inv.noteId, inv.invitationLink]));
    const linksByNotePk = groupByNotePk(links);
    const tagsByNotePk = groupByNotePk(tags);

    const notesWithAdditionalFields = notes.map((note) => {
      const noteBacklinks: Backlink[] = [];
      const uuid = note.UUID.toLowerCase();
      links?.forEach((link) => {
        if (link.url?.includes(uuid)) {
          const originalNote = notesByPk.get(link.notePk);
          if (!originalNote) return;

          noteBacklinks.push({
            id: link.id,
            title: originalNote.title,
            url: getOpenNoteURL(originalNote.UUID),
          });
        }
      });

      return {
        ...note,
        invitationLink: invitationsByNoteId.get(note.id) ?? null,
        links: linksByNotePk.get(note.pk) ?? [],
        backlinks: noteBacklinks,
        tags: tagsByNotePk.get(note.pk) ?? [],
      };
    });

    const [activeNotes, deletedNotes] = partition(
      notesWithAdditionalFields,
      (note) => note.folder !== "Recently Deleted",
    );
    const [pinnedNotes, unpinnedNotes] = partition(activeNotes, (note) => note.pinned);

    return { pinnedNotes, unpinnedNotes, deletedNotes, allNotes: [...pinnedNotes, ...unpinnedNotes, ...deletedNotes] };
  }, [data, invitations, links, tags]);

  return {
    data: notesData,
    ...rest,
  };
};
