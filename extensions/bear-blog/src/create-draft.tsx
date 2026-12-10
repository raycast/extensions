import { LaunchProps, useNavigation } from "@raycast/api";
import { PostEditor, EditorValues } from "./post-editor";
import { PostView } from "./post-view";

export default function CreateDraft({
  draftValues,
}: LaunchProps<{ draftValues: EditorValues }>) {
  const { push } = useNavigation();
  return (
    <PostEditor
      draft={draftValues}
      onSaved={(post) => push(<PostView post={post} />)}
    />
  );
}
