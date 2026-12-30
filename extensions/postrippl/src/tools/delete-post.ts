import { Action, type Tool } from "@raycast/api";
import { deletePost, getPost } from "../lib/api";
import { formatWhen } from "../lib/dates";
import { toInfo } from "../lib/tools";

type Input = {
  /** The id of the post to delete, from list-posts. */
  postId: string;
};

export const confirmation: Tool.Confirmation<Input> = async ({ postId }) => {
  const post = await getPost(postId);
  return {
    style: Action.Style.Destructive,
    message:
      post.status === "draft" ? "Delete this draft? You can't undo this." : "Delete this post? You can't undo this.",
    info: toInfo({
      Text: post.caption ?? undefined,
      When: post.status === "draft" ? undefined : formatWhen(new Date(post.scheduledFor)),
    }),
  };
};

export default function tool({ postId }: Input) {
  return deletePost(postId);
}
