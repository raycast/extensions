import type { LaunchProps } from "@raycast/api";
import { KindNoteForm } from "./components/KindNoteForm";
import type { KindNoteDraft } from "./lib/note";

export default function Command(props: LaunchProps<{ arguments: Arguments.KindNote; draftValues: KindNoteDraft }>) {
  return <KindNoteForm name={props.arguments.name} draft={props.draftValues} enableDrafts />;
}
