import { LaunchProps } from "@raycast/api";
import NotesList from "./components/notesList";
import StoreGate from "./components/storeGate";
import { noteIdFrom } from "./lib/links";
import type { NoteLaunchContext } from "./lib/links";

export default function Command(props: LaunchProps<{ launchContext: NoteLaunchContext }>) {
  return (
    <StoreGate>
      {/* A quicklink to a note opens the list with that note selected */}
      <NotesList selectedNoteId={noteIdFrom(props.launchContext)} />
    </StoreGate>
  );
}
