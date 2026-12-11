import { statusOf } from "../bear-api";
import { bear } from "../connection";

type Input = {
  /** The uid of the post or page returned by list-posts. */
  uid: string;
};
export default async function readPost({ uid }: Input) {
  const post = await bear().post(uid);
  return {
    title: post.title,
    status: statusOf(post),
    content: post.content,
    url: post.publish ? post.url : undefined,
  };
}
