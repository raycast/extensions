import { Action, type Tool } from "@raycast/api";
import { deletePost, getPost } from "../lib/api";
import { describeCard, toCard } from "../lib/confirmation";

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
    info: await describeCard(toCard(post)),
  };
};

export default function tool({ postId }: Input) {
  return deletePost(postId);
}
