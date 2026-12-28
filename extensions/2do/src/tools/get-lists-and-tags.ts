import { List, Tag, twoDo } from "../2do";
import { loadSmartLists } from "../smart-lists";

/**
 * Get 2Do's lists, smart lists, and tags, with the IDs and scopes the other tools take.
 */
export default async function () {
  const [{ list }, smartLists, { tags }] = await Promise.all([
    twoDo<{ list: List[] }>("list_lists"),
    loadSmartLists(),
    twoDo<{ tags: (Tag & { paused?: boolean })[] }>("list_tags"),
  ]);
  return {
    lists: list.filter((l) => !l.archived).map((l) => ({ listId: l.list_id, title: l.title, scope: l.collection_id })),
    smartLists: smartLists.map((l) => ({ title: l.title, scope: l.collection_id })),
    tags: tags.map((t) => ({
      tagId: t.tag_id,
      title: t.title,
      ...(t.paused && { pausedScope: `paused-tag:${t.tag_id}` }),
    })),
  };
}
