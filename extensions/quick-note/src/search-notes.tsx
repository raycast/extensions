import { Action, ActionPanel, Icon, List } from "@raycast/api";
import { runAppleScript, usePromise } from "@raycast/utils";
import { useRef, useState } from "react";
import { Note, NoteListItem } from "./note-list-item";
import { isQuickNoteInstalled, quickNoteAppStoreUrl } from "./utils";

type Folder = {
  id: string;
  name: string;
};

const automationSettingsUrl = "x-apple.systempreferences:com.apple.preference.security?Privacy_Automation";

// osascript's stderr, when present, is the readable part; the error message also starts with "Command failed …".
function errorDetails(error: unknown) {
  const stderr = (error as { stderr?: unknown })?.stderr;
  if (typeof stderr === "string" && stderr.trim() !== "") return stderr.trim();
  return error instanceof Error ? error.message : String(error);
}

// macOS reports a denied Automation permission ("Not authorized to send Apple events") as error -1743.
function isAutomationPermissionError(error: unknown) {
  return errorDetails(error).includes("(-1743)");
}

type SearchResult = {
  notes: Note[];
  folders: Folder[];
};

async function searchNotes(searchText: string, signal?: AbortSignal): Promise<SearchResult> {
  const foldersResult = await runAppleScript('tell application "Quick Note" to get json of every folder', { signal });
  const folders: Folder[] = JSON.parse("[" + foldersResult + "]");

  const notesResult = await runAppleScript(
    `
    on run argv
      tell application "Quick Note"
        set results to search (item 1 of argv)

        if (count of results) = 0 then
          return "[]"
        end if

        set result to ""
        repeat with n in results
          set result to result & "," & (json of n)
        end repeat
        set result to text 2 thru end of result as string -- remove the first comma
        set result to "[" & result & "]"
        return result
      end tell
    end run
    `,
    [searchText],
    { signal },
  );
  const notes: Note[] = JSON.parse(notesResult);

  return { notes, folders };
}

export default function Command() {
  const [searchText, setSearchText] = useState("");
  const { data: isInstalled, isLoading: isCheckingInstall } = usePromise(isQuickNoteInstalled);

  // usePromise aborts the previous search (killing its osascript) whenever the search text changes.
  const abortable = useRef<AbortController>(null);
  const {
    data,
    error,
    isLoading: isSearching,
    revalidate,
  } = usePromise((text: string) => searchNotes(text, abortable.current?.signal), [searchText], {
    execute: isInstalled === true && searchText !== "",
    abortable,
    // Errors are shown in the view by renderErrorView, so skip the hook's default failure toast.
    onError: () => {},
  });
  const notes = data?.notes ?? [];
  const folders = data?.folders ?? [];
  const isLoading = isCheckingInstall || isSearching;

  function renderErrorView(error: unknown) {
    const needsPermission = isAutomationPermissionError(error);
    return (
      <List.EmptyView
        icon={Icon.Warning}
        title={needsPermission ? "Quick Note Needs Permission" : "Couldn't Search Notes"}
        description={
          needsPermission
            ? "Allow Raycast to control Quick Note in System Settings → Privacy & Security → Automation, then try again."
            : errorDetails(error)
        }
        actions={
          <ActionPanel>
            <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={revalidate} />
            {needsPermission && (
              <Action.Open title="Open Automation Settings" icon={Icon.Gear} target={automationSettingsUrl} />
            )}
          </ActionPanel>
        }
      />
    );
  }

  function renderFlatNotesList(notes: Note[]) {
    return notes.map((note) => <NoteListItem note={note} key={note.id} />);
  }

  function renderSectionedNotesList(notes: Note[], folders: Folder[]) {
    return (
      <>
        <List.Section title="Favorite Notes">
          {notes
            .filter((note) => note.favorite)
            .map((note) => (
              <NoteListItem note={note} key={note.id} />
            ))}
        </List.Section>
        <List.Section title="Ungrouped">
          {notes
            .filter((note) => !note.favorite && note.folderName == null)
            .map((note) => (
              <NoteListItem note={note} key={note.id} />
            ))}
        </List.Section>
        {folders.map((folder) => (
          <List.Section title={folder.name} key={folder.id}>
            {notes
              .filter((note) => !note.favorite && note.folderId === folder.id)
              .map((note) => (
                <NoteListItem note={note} key={note.id} />
              ))}
          </List.Section>
        ))}
      </>
    );
  }

  function shouldRenderSectionedList(notes: Note[]) {
    // Sectioned list if there is at least one favorite note, or if there are folders with notes
    if (notes.filter((note) => note.favorite).length > 0) {
      return true;
    }
    if (notes.filter((note) => note.folderName != null).length > 0) {
      return true;
    }
    return false;
  }

  if (isInstalled === false) {
    return (
      <List>
        <List.EmptyView
          icon={Icon.Download}
          title="Quick Note Is Not Installed"
          description="Install the Quick Note app from the Mac App Store to search your notes"
          actions={
            <ActionPanel>
              <Action.Open title="Get Quick Note" target={quickNoteAppStoreUrl} />
            </ActionPanel>
          }
        />
      </List>
    );
  }

  return (
    <List isLoading={isLoading} onSearchTextChange={setSearchText} searchBarPlaceholder="Search notes...">
      {searchText === "" ? (
        <List.EmptyView title="Search Your Notes" description="Type something to find notes" />
      ) : error !== undefined ? (
        renderErrorView(error)
      ) : notes.length === 0 && !isLoading ? (
        <List.EmptyView title="No notes were found" description={`No notes match "${searchText}"`} />
      ) : shouldRenderSectionedList(notes) ? (
        renderSectionedNotesList(notes, folders)
      ) : (
        renderFlatNotesList(notes)
      )}
    </List>
  );
}
