import { LocalStorage } from "@raycast/api";
import { useLocalStorage } from "@raycast/utils";
import { useEffect, useRef, useState } from "react";
import { DRAFT_MAX_AGE_MS, readDraftFile, removeDraftFile, writeDraftFile } from "../lib/draft-files";
import { PATTERNS_ROOT } from "./deliver";

// Drafts for the item editors (ISC-124). Raycast's own `Form` `enableDrafts` doesn't apply: it skips
// forms pushed by navigation, and every form here is pushed (@raycast/api 2.11.1, index.d.ts:4785).
// Kept in LocalStorage (the ISA's state rule), a chain's in a file (ISC-157.5), offered back by an explicit
// action, never restored on its own, and cleared only after a successful save.

export const DRAFT_MAX_BYTES = 256 * 1024;
const WRITE_DELAY_MS = 500;

export interface Draft<V> {
  values: V;
  savedAt: string;
}

export const same = (a: object, b: object) => JSON.stringify(a) === JSON.stringify(b);

/**
 * `current` is what the form holds now; `baseline` what it opened with. Only an edit (current differs
 * from baseline) is written, after a pause. `draft` is a stored draft from an earlier visit, offered
 * until `dismiss()` hides the offer (restoring it) or `clear()` deletes it (a successful save). While it is
 * on offer nothing is written over it, so new typing isn't kept. `tooBig` says the values are past
 * the limit, so they aren't kept either. With `file` the draft is a file in its folder, and only then can it be
 * bigger, since LocalStorage isn't meant for large values; one an earlier version left there is still offered.
 */
export function useDraft<V extends object>(
  key: string,
  current: V,
  baseline: V,
  file?: { dir: string; maxBytes: number },
) {
  const dir = file?.dir;
  const maxBytes = file?.maxBytes ?? DRAFT_MAX_BYTES;
  const [draft, setDraft] = useState<Draft<V>>();
  /** The write waiting out its pause, and the values it will write. */
  const pending = useRef<{ timer: ReturnType<typeof setTimeout>; values: V }>(undefined);
  const cleared = useRef(false);
  /** Whether an earlier visit's draft is on offer; undefined until the stored one has been read. */
  const offered = useRef<boolean>(undefined);
  /** Whether this visit has written over what was stored. */
  const wrote = useRef(false);
  const [baseBody] = useState(() => JSON.stringify(baseline));
  const [inFile] = useState(() => (dir ? (readDraftFile(dir, key) as Draft<V> | undefined) : undefined));
  const remove = async () => {
    try {
      if (dir) removeDraftFile(dir, key);
    } catch {
      /* it ages out in a week */
    }
    await LocalStorage.removeItem(key).catch(() => undefined);
  };
  const write = async (values: V) => {
    // Closed before the read landed: look now, so a draft never offered isn't lost either.
    if (offered.current ?? inFile ?? (await LocalStorage.getItem(key).catch(() => undefined))) return;
    const d: Draft<V> = { values, savedAt: new Date().toISOString() };
    if (!dir) {
      wrote.current = true;
      return LocalStorage.setItem(key, JSON.stringify(d)).catch(() => undefined);
    }
    try {
      writeDraftFile(dir, key, JSON.stringify(d), PATTERNS_ROOT);
      wrote.current = true;
    } catch {
      return; // whatever was stored before stays
    }
    await LocalStorage.removeItem(key).catch(() => undefined);
  };

  // The stored draft is read once per key through Raycast's hook; writes stay below, debounced.
  // Runs when the read lands (isLoading flips once), so the offer is made once, never after dismiss().
  const stored = useLocalStorage<Draft<V>>(key);
  useEffect(() => {
    if (stored.isLoading) return;
    offered.current = false;
    const d = inFile ?? stored.value;
    if (!d) return;
    const fresh = typeof d.savedAt === "string" && Date.now() - Date.parse(d.savedAt) <= DRAFT_MAX_AGE_MS;
    if (!fresh || !d.values) return void remove();
    if (same(d.values, baseline)) return;
    offered.current = true;
    setDraft(d);
  }, [stored.isLoading]);

  useEffect(() => {
    // Raycast closing mid-pause: write what is pending rather than lose it.
    return () => {
      if (!pending.current) return;
      clearTimeout(pending.current.timer);
      if (!cleared.current) write(pending.current.values);
    };
  }, [key]);

  const body = JSON.stringify(current);
  const tooBig = body !== baseBody && Buffer.byteLength(body) > maxBytes;
  useEffect(() => {
    // Edited back to what it opened with: what this visit typed, waiting or written, is no longer a draft.
    if (body === baseBody) {
      clearTimeout(pending.current?.timer);
      pending.current = undefined;
      if (!wrote.current || cleared.current) return;
      wrote.current = false;
      void remove();
      return;
    }
    if (cleared.current) return;
    // Too large to keep: an earlier, smaller version waiting to be written would be stale, so it goes too.
    if (tooBig) {
      clearTimeout(pending.current?.timer);
      pending.current = undefined;
      return;
    }
    clearTimeout(pending.current?.timer);
    const values = current;
    pending.current = {
      values,
      timer: setTimeout(() => {
        pending.current = undefined;
        write(values);
      }, WRITE_DELAY_MS),
    };
  }, [body]);

  return {
    draft,
    tooBig,
    /** Hides the offer; the stored draft stays until a successful save. */
    dismiss: () => {
      offered.current = false;
      setDraft(undefined);
    },
    /** After a successful save: cancels any pending write and deletes the stored draft. */
    clear: async () => {
      cleared.current = true;
      clearTimeout(pending.current?.timer);
      pending.current = undefined;
      setDraft(undefined);
      await remove();
    },
  };
}
