import type { LaunchProps } from "@raycast/api";
import { PostForm, type PostFormValues } from "./components/post-form";

export default function NewPost({ draftValues, fallbackText }: LaunchProps<{ draftValues: PostFormValues }>) {
  return <PostForm draftValues={draftValues ?? { caption: fallbackText }} enableDrafts />;
}
