import assert from "node:assert/strict";
import test from "node:test";
import { openEditDraft } from "../src/edit-draft.ts";

test("reopens only the same blog and post, retaining the original for conflict review", async () => {
  const items = new Map();
  const storage = {
    getItem: async (key) => items.get(key),
    setItem: async (key, value) => items.set(key, value),
    removeItem: async (key) => items.delete(key),
  };
  const blog = "https://bearblog.dev/journal/api/v1/";
  const post = {
    uid: "one",
    title: "First version",
    content: "Original",
    token: "private-preview-token",
  };
  const edit = await openEditDraft(storage, blog, post);
  assert.equal(edit.restored, undefined);
  await Promise.all([
    edit.change({ content: "First try" }),
    edit.change({ content: "Final edit", published_date: null }),
    edit.change({ title: "" }),
  ]);
  const resume = await openEditDraft(storage, blog.slice(0, -1), {
    ...post,
    content: "Changed on Bear",
  });
  assert.equal(resume.original.content, "Original");
  assert.equal(resume.original.token, undefined);
  assert.deepEqual(resume.restored, {
    content: "Final edit",
    published_date: null,
    title: "",
  });
  assert.equal(
    (await openEditDraft(storage, blog, { ...post, uid: "two" })).restored,
    undefined,
  );
  assert.equal(
    (await openEditDraft(storage, blog.replace("journal", "other"), post))
      .restored,
    undefined,
  );
  await Promise.all([
    resume.change({ content: "One more edit" }),
    resume.clear(),
  ]);
  assert.equal((await openEditDraft(storage, blog, post)).restored, undefined);
});
