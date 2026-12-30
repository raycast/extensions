import { useEffect, useState } from "react";
import { ensureBadges } from "../lib/artwork";
import type { ReminderList } from "../lib/types";

/** Render missing list badges in the background, then re-render once they exist. */
export function useBadges(lists?: ReminderList[]) {
  const [, setVersion] = useState(0);
  const key = lists?.map((list) => `${list.color?.hex}${list.badge?.emoji}${list.badge?.symbol}`).join("|");
  useEffect(() => {
    if (!lists?.length) return;
    ensureBadges(lists)
      .then((changed) => changed && setVersion((version) => version + 1))
      .catch(() => undefined);
  }, [key]);
}
