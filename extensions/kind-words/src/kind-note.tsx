import type { LaunchProps } from "@raycast/api";
import { KindNoteForm, type KindNoteDraft } from "./components/KindNoteForm";

export default function Command(props: LaunchProps<{ arguments: Arguments.KindNote; draftValues: KindNoteDraft }>) {
  return <KindNoteForm name={props.arguments.name} draft={props.draftValues} enableDrafts />;
}
