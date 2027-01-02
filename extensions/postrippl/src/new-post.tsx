import { type LaunchProps, showToast, Toast } from "@raycast/api";
import { useEffect } from "react";
import { PostForm, type PostFormValues } from "./components/post-form";
import { isFromThisKey } from "./lib/form-drafts";

export default function NewPost({ draftValues, fallbackText }: LaunchProps<{ draftValues: PostFormValues }>) {
  // Another key can be another team: its text, files and accounts must not come back here.
  const isForeign = draftValues !== undefined && !isFromThisKey(draftValues);

  useEffect(() => {
    if (isForeign) {
      void showToast({
        style: Toast.Style.Failure,
        title: "Started a new post",
        message: "The unfinished one was written with another API key",
      });
    }
  }, [isForeign]);

  return <PostForm draftValues={draftValues && !isForeign ? draftValues : { caption: fallbackText }} enableDrafts />;
}
