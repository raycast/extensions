import { getPreferenceValues } from "@raycast/api";
import NotesWidget from "../components/notesWidget";

export default function Notes() {
  const { show } = getPreferenceValues<Preferences.Widgets.Notes>();
  return <NotesWidget layout="list" show={show} />;
}
