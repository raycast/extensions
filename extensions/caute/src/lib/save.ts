/**
 * Saving: a page by its address, words, or a file. Everything is `source: "api"` from `raycast`. Tags sent without the
 * permission to apply them arrive in Caute as suggestions, which is how it is meant to be: the person confirms them.
 */

import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { basename } from "node:path";
import { CauteError, type Caute } from "./http";

/** The most that goes in the request itself. A larger file is uploaded first. */
export const INLINE_LIMIT = 10 * 1024 * 1024;

/** Caute's own storage, the only place a larger file is sent. */
export const STORAGE = "https://bb2553b05ad223cc97bc594c41f117d0.r2.cloudflarestorage.com";

export interface Saved {
  id: string;
  duplicate: boolean;
}

export type Thing = { url: string } | { text: string } | { file: string };

export interface Extras {
  tags?: string[];
  spaceId?: string;
  /** Where words were selected, so the card says where they came from. */
  page?: { url: string; title?: string };
}

export type From = "page" | "words" | "files" | "clipboard" | "other";

/** What to offer first: what the person selected, before the page it is on, which is there whether they meant it or not. */
export function firstOf(found: { page: unknown; words: string | null; files: string[] }): From {
  return found.files.length ? "files" : found.words ? "words" : found.page ? "page" : "clipboard";
}

/** An address on its own is a page to save; anything else is words. */
export function thingOf(content: string): Thing | null {
  const said = content.trim();
  if (!said) return null;
  return isAddress(said) ? { url: said } : { text: content };
}

export function isAddress(said: string): boolean {
  if (!/^https?:\/\/\S+$/i.test(said)) return false;
  try {
    return !!new URL(said).hostname;
  } catch {
    return false;
  }
}

export async function save(api: Caute, thing: Thing, extras: Extras, key: string): Promise<Saved> {
  const common = {
    source: "api",
    context: {
      source_app: "raycast",
      ...("text" in thing && extras.page
        ? { url: extras.page.url, ...(extras.page.title ? { title: extras.page.title } : {}), kind: "selection" }
        : {}),
    },
    ...(extras.tags?.length ? { tags: extras.tags } : {}),
    ...(extras.spaceId ? { space_id: extras.spaceId } : {}),
  };
  if (!("file" in thing)) return api<Saved>("/v1/items", { method: "POST", json: { ...common, ...thing }, key });

  const filename = basename(thing.file);
  let bytes: Uint8Array<ArrayBuffer>;
  try {
    bytes = new Uint8Array(await readFile(thing.file));
  } catch {
    throw new CauteError(`${filename} couldn't be read. A folder can't be saved, only the files in it.`);
  }
  if (bytes.byteLength <= INLINE_LIMIT) {
    return api<Saved>("/v1/items", {
      method: "POST",
      key,
      form: () => {
        const form = new FormData();
        form.append("file", new Blob([bytes]), filename);
        form.append("metadata", JSON.stringify(common));
        return form;
      },
    });
  }
  const upload = await api<{ upload_id: string; url: string; headers?: Record<string, string> }>("/v1/uploads", {
    method: "POST",
    key: `${key}-upload`,
    json: {
      filename,
      byte_size: bytes.byteLength,
      sha256: createHash("sha256").update(bytes).digest("hex"),
      ...(extras.spaceId ? { space_id: extras.spaceId } : {}),
    },
  });
  await put(upload.url, upload.headers ?? {}, bytes, filename);
  return api<Saved>("/v1/items", { method: "POST", key, json: { ...common, upload_id: upload.upload_id } });
}

/** To the address Caute gave for these bytes alone. It carries its own permission, so no token goes with it. */
async function put(url: string, headers: Record<string, string>, body: Uint8Array<ArrayBuffer>, filename: string) {
  if (!URL.canParse(url) || new URL(url).origin !== STORAGE) {
    throw new CauteError(`${filename} wasn't sent: the address to upload it to isn't Caute's storage.`);
  }
  for (let attempt = 0; ; attempt++) {
    const sent = await fetch(url, { method: "PUT", headers, body, redirect: "error" }).catch(() => null);
    if (sent?.ok) return;
    if (attempt >= 2) throw new CauteError(`${filename} didn't finish uploading. Try again.`, sent?.status);
    await new Promise((done) => setTimeout(done, 1000 * 2 ** attempt));
  }
}

/** A note on a card, or one of its own. */
export function writeNote(api: Caute, body: string, on: { itemId?: string; spaceId?: string }, key: string) {
  return api<{ id: string }>("/v1/notes", {
    method: "POST",
    key,
    json: {
      body,
      ...(on.itemId ? { annotates: { item_id: on.itemId } } : {}),
      ...(on.spaceId ? { space_id: on.spaceId } : {}),
      context: { source_app: "raycast" },
    },
  });
}

/**
 * One key per thing saved, the same each time that thing is sent again: pressing Save after a failure is the same save,
 * and changing anything about it first makes it another.
 */
export function keyKeeper(make: () => string) {
  const kept = new Map<string, string>();
  return (...what: unknown[]): string => {
    const now = JSON.stringify(what);
    const key = kept.get(now) ?? make();
    kept.set(now, key);
    return key;
  };
}
