// The link a quicklink to a note opens: View Notes, told which note to select.

/** What such a link hands to View Notes. */
export interface NoteLaunchContext {
  noteId?: string;
}

/** A deeplink to View Notes (`viewNotesLink`) that selects the note with this id. */
export const noteDeeplink = (viewNotesLink: string, noteId: string): string => {
  const context: NoteLaunchContext = { noteId };
  return `${viewNotesLink}?context=${encodeURIComponent(JSON.stringify(context))}`;
};

/** The note id in what View Notes was launched with, if it was launched from such a link. */
export const noteIdFrom = (launchContext: unknown): string | undefined => {
  if (typeof launchContext !== "object" || launchContext === null) {
    return undefined;
  }
  const { noteId } = launchContext as NoteLaunchContext;
  return typeof noteId === "string" && noteId !== "" ? noteId : undefined;
};
