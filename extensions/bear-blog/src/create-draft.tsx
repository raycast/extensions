import { LaunchProps, popToRoot } from "@raycast/api";
import { useState } from "react";
import { PostSummary } from "./bear-api";
import { PostEditor, EditorValues } from "./post-editor";
import { PostView } from "./post-view";

export default function CreateDraft({
  draftValues,
}: LaunchProps<{ draftValues: EditorValues }>) {
  const [saved, setSaved] = useState<PostSummary>();
  return saved ? (
    <PostView post={saved} onDeleted={() => void popToRoot()} />
  ) : (
    <PostEditor draft={draftValues} onSaved={setSaved} />
  );
}
