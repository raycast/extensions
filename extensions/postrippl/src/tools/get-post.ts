import { getPost } from "../lib/api";
import { summarizePost } from "../lib/tools";

type Input = {
  /** The post's id, from list-posts or create-post. */
  postId: string;
};

export default async function tool({ postId }: Input) {
  return summarizePost(await getPost(postId));
}
