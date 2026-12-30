import { getPreferenceValues } from "@raycast/api";
import NotesWidget from "../components/notesWidget";

export default function NoteCards() {
  const { show } = getPreferenceValues<Preferences.Widgets.NoteCards>();
  return <NotesWidget layout="cards" show={show} />;
}
