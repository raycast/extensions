import { usePromise } from "@raycast/utils";
import { useCallback, useMemo, useRef, useState } from "react";
import { ReadCache } from "./read-cache";
import type { Person, Space, WebexClient } from "./webex";

export type PostingAccess = { canPost: true } | { canPost: false; reason: string };

const moderatorLifetime = 2 * 60_000;
const moderatorRequests = 3;
const moderatorCache = new ReadCache<boolean>(100);
const allowed: PostingAccess = { canPost: true };

function moderatorKey(accountId: string, roomId: string): string {
  return JSON.stringify([accountId, roomId]);
}

function needsModeratorCheck({ isAnnouncementOnly, isReadOnly }: Space): boolean {
  return !!isAnnouncementOnly && !isReadOnly;
}

// `null` means the moderator lookup failed; `undefined` means it has not finished.
export function postingAccess(space: Space, isModerator: boolean | null | undefined): PostingAccess {
  if (space.isReadOnly) return { canPost: false, reason: "This space is read-only." };
  if (!space.isAnnouncementOnly || isModerator === true) return allowed;
  if (isModerator === false) return { canPost: false, reason: "Only moderators can post in this announcement space." };
  if (isModerator === null) {
    return { canPost: false, reason: "Could not check whether you can post in this announcement space." };
  }
  return { canPost: false, reason: "Checking whether you can post in this announcement space…" };
}

export function useSpacePosting(
  webex: WebexClient | undefined,
  account: Person | undefined,
  spaces: Space[],
): { accessFor: (space: Space) => PostingAccess; reload: () => void } {
  const abortable = useRef<AbortController>(null);
  const [retryVersion, setRetryVersion] = useState(0);
  const roomIdsKey = JSON.stringify(spaces.filter(needsModeratorCheck).map(({ id }) => id));
  const roomIds = useMemo(() => JSON.parse(roomIdsKey) as string[], [roomIdsKey]);
  const reload = useCallback(() => setRetryVersion((version) => version + 1), []);
  const loadModerators = useCallback(
    async (ids: string[], signal: AbortSignal) => {
      const moderators = new Map<string, boolean | null>();
      if (!webex || !account) return { webex, moderators };
      const queue = ids.values();
      const check = async () => {
        for (const id of queue) {
          const key = moderatorKey(account.id, id);
          let isModerator = moderatorCache.get(key);
          if (isModerator === undefined) {
            isModerator = await webex.isModerator(id, account.id, signal).catch(() => undefined);
            signal.throwIfAborted();
            if (isModerator !== undefined) moderatorCache.set(key, isModerator, moderatorLifetime);
          }
          moderators.set(id, isModerator ?? null);
        }
      };
      await Promise.all(Array.from({ length: Math.min(moderatorRequests, ids.length) }, check));
      return { webex, moderators };
    },
    [account, webex],
  );
  const { data } = usePromise(
    (load: typeof loadModerators, ids: string[], version: number) =>
      load(ids, abortable.current!.signal).then((result) => ({ ...result, version })),
    [loadModerators, roomIds, retryVersion],
    { abortable, execute: !!webex && !!account && roomIds.length > 0 },
  );

  return {
    accessFor: (space) => {
      if (!needsModeratorCheck(space) || !account) return postingAccess(space, undefined);
      const moderators = data && data.webex === webex && data.version === retryVersion ? data.moderators : undefined;
      const isModerator = moderators?.has(space.id)
        ? moderators.get(space.id)
        : moderatorCache.peek(moderatorKey(account.id, space.id));
      return postingAccess(space, isModerator);
    },
    reload,
  };
}
