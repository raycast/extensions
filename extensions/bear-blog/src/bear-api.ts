import { isDeepStrictEqual } from "node:util";
import * as v from "valibot";

const webUrl = v.pipe(v.string(), v.url(), v.regex(/^https?:\/\//i));
const textField = v.nullish(v.string(), "");
const textFields = {
  slug: textField,
  alias: textField,
  canonical_url: textField,
  meta_description: textField,
  meta_image: textField,
  lang: textField,
  class_name: textField,
};
const postFields = {
  ...textFields,
  uid: v.string(),
  title: v.string(),
  url: webUrl,
  tags: v.nullish(v.array(v.string()), []),
  publish: v.boolean(),
  is_page: v.nullish(v.boolean(), false),
  discoverable: v.nullish(v.boolean(), false),
  published_date: v.nullish(v.string()),
  last_modified: v.nullish(v.string()),
  token: v.nullish(v.string()),
};
const postSummary = v.object(postFields);
const post = v.object({ ...postFields, content: v.string() });
const image = v.object({
  id: v.union([v.string(), v.number()]),
  url: webUrl,
  name: v.string(),
  type: v.string(),
  created_at: v.nullish(v.string()),
  tags: v.nullish(v.array(v.string()), []),
});
const nextPage = v.nullable(v.pipe(v.number(), v.integer(), v.minValue(1)));
const postsPage = v.object({
  count: v.number(),
  posts: v.array(postSummary),
  next_page: nextPage,
});
const imagesPage = v.object({
  count: v.number(),
  media: v.array(image),
  next_page: nextPage,
});
export type PostSummary = v.InferOutput<typeof postSummary>;
export type Post = v.InferOutput<typeof post>;
export type BlogImage = v.InferOutput<typeof image>;
export type PostStatus = "draft" | "published" | "scheduled";
export type PostFilter = PostStatus | "all" | "posts" | "pages";
export type PostInput = Pick<Post, "title" | "content" | "tags"> &
  Partial<
    Pick<Post, keyof typeof textFields | "is_page" | "discoverable" | "publish">
  > & { published_date?: string };

export function statusOf(post: PostSummary): PostStatus {
  if (!post.publish) return "draft";
  return post.published_date && Date.parse(post.published_date) > Date.now()
    ? "scheduled"
    : "published";
}

export function browserUrl(post: PostSummary) {
  if (post.publish) return post.url;
  if (!post.token) return undefined;
  const url = new URL(post.url);
  url.searchParams.set("token", post.token);
  return url.href;
}

export class BearApi {
  private readonly base: string;
  private readonly key: string;

  constructor(apiUrl: string, key: string) {
    // Only send this blog's write-enabled key to the official Bear API.
    const match = /^https:\/\/bearblog\.dev\/([a-z0-9-]+)\/api\/v1\/?$/i.exec(
      apiUrl.trim(),
    );
    if (!match)
      throw new Error(
        "Copy the API URL from Bear Blog → Settings → API into extension preferences.",
      );
    this.base = `https://bearblog.dev/${match[1].toLowerCase()}/api/v1/`;
    this.key = key.trim();
  }

  private async request(
    path: string,
    method = "GET",
    body?: object,
    signal?: AbortSignal,
  ) {
    const multipart = body instanceof FormData;
    const response = await fetch(this.base + path, {
      method,
      signal,
      redirect: "error",
      headers: {
        Authorization: `Bearer ${this.key}`,
        ...(body && !multipart && { "Content-Type": "application/json" }),
      },
      body: multipart ? body : body && JSON.stringify(body),
    });
    if (!response.ok) {
      const error = v.safeParse(
        v.object({ error: v.string() }),
        await response.json().catch(() => null),
      );
      if (response.status === 401)
        throw new Error("Check the API key in extension preferences.");
      if (response.status === 403)
        throw new Error("The Bear Blog API requires an upgraded blog.");
      if (response.status === 429) {
        const wait = response.headers.get("Retry-After");
        throw new Error(
          wait
            ? `Rate limit reached. Try again in ${wait} seconds.`
            : "Rate limit reached. Try again later.",
        );
      }
      throw new Error(
        error.success
          ? error.output.error
          : `Bear Blog returned HTTP ${response.status}.`,
      );
    }
    if (method === "DELETE") return;
    const json: unknown = await response.json();
    return json;
  }

  async posts(page: number, filter: PostFilter, signal?: AbortSignal) {
    const query = new URLSearchParams({ page: String(page) });
    if (filter === "pages" || filter === "posts")
      query.set("is_page", String(filter === "pages"));
    else if (filter !== "all") query.set("status", filter);
    return v.parse(
      postsPage,
      await this.request(`post/?${query}`, "GET", undefined, signal),
    );
  }

  async images(page: number) {
    return v.parse(
      imagesPage,
      await this.request(`media/?type=image&page=${page}`),
    );
  }

  async uploadImage(name: string, file: Blob, raw: boolean) {
    if (file.size > 10 * 1024 * 1024)
      throw new Error("Choose an image of 10 MB or less.");
    const form = new FormData();
    form.append("file", file, name);
    if (raw) form.append("raw", "true");
    return v.parse(image, await this.request("media/", "POST", form));
  }

  async post(uid: string) {
    return v.parse(
      post,
      await this.request(`post/${encodeURIComponent(uid)}/`),
    );
  }

  async createPost(fields: PostInput) {
    const body = Object.fromEntries(
      Object.entries(fields).filter(
        ([key, value]) => !(key in textFields) || value !== "",
      ),
    );
    return v.parse(
      postSummary,
      await this.request("post/", "POST", { publish: false, ...body }),
    );
  }

  async updatePost(uid: string, fields: Partial<PostInput>) {
    return v.parse(
      postSummary,
      await this.request(`post/${encodeURIComponent(uid)}/`, "PATCH", fields),
    );
  }

  async deletePost(uid: string) {
    await this.request(`post/${encodeURIComponent(uid)}/`, "DELETE");
  }

  async deleteImage(id: BlogImage["id"]) {
    await this.request(`media/${encodeURIComponent(id)}/`, "DELETE");
  }

  async saveChanges(
    original: Post,
    edited: Partial<PostInput>,
    resolve?: ResolveConflict,
  ): Promise<PostSummary | undefined> {
    const local = changedFields(original, edited);
    if (!Object.keys(local).length) return original;
    const remote = await this.post(original.uid);
    const pending = changedFields(remote, local);
    const changedOnBear = (key: keyof PostInput) =>
      !sameField(key, original[key], remote[key]);
    const keys = Object.keys(pending) as (keyof PostInput)[];
    const conflicts = keys.filter(changedOnBear);
    // Status and publication date together determine whether a post is live or scheduled.
    if (
      ("publish" in local || "published_date" in local) &&
      (changedOnBear("publish") || changedOnBear("published_date")) &&
      keys.some((key) => key === "publish" || key === "published_date")
    ) {
      for (const key of ["publish", "published_date"] as const) {
        if (!conflicts.includes(key)) conflicts.push(key);
      }
    }
    if (!conflicts.length)
      return keys.length ? this.updatePost(remote.uid, pending) : remote;
    if (!resolve)
      throw new Error(
        "This post changed on Bear Blog. Reopen it to review the latest version.",
      );
    const mine = { ...original, ...local };
    const choice = await resolve(conflicts, mine, remote);
    if (!choice) return;
    if (choice === "bear") {
      for (const key of conflicts) delete pending[key];
    } else if (conflicts.includes("publish")) {
      pending.publish = mine.publish;
      if (mine.published_date) pending.published_date = mine.published_date;
    }
    // The comparison may stay open while someone edits in the dashboard again.
    return this.saveChanges(remote, pending, resolve);
  }
}

export type ResolveConflict = (
  keys: (keyof PostInput)[],
  mine: Post,
  remote: Post,
) => Promise<"mine" | "bear" | undefined>;

function changedFields(original: Post, edited: Partial<PostInput>) {
  const patch = { ...edited };
  for (const key of Object.keys(patch) as (keyof PostInput)[]) {
    const value = patch[key];
    if (value === undefined || sameField(key, original[key], value)) {
      delete patch[key];
    }
  }
  return patch;
}

function sameField(
  key: keyof PostInput,
  left: Post[keyof PostInput],
  right: Post[keyof PostInput],
) {
  if (
    key === "published_date" &&
    typeof left === "string" &&
    typeof right === "string"
  )
    return Date.parse(left) === Date.parse(right);
  return isDeepStrictEqual(left, right);
}

export function imageMarkdown(image: Pick<BlogImage, "name" | "url">) {
  const alt = image.name.replace(/[\\[\]]/g, "\\$&");
  const url = new URL(image.url).href
    .replace(/\(/g, "%28")
    .replace(/\)/g, "%29");
  return `![${alt}](${url})`;
}
