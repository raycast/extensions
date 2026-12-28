import type { CommentReaction, ReactionChoice } from "./api";
import { UI } from "./strings";

export type ReactionTarget = "post" | "comment";

export interface ReactionCost {
  coins: number;
  authorReward: number;
  special: boolean;
}

function reactionEmoji(item: ReactionChoice | undefined): string | undefined {
  if (typeof item === "string") return item || undefined;
  return typeof item?.emoji === "string" && item.emoji ? item.emoji : undefined;
}

function isSpecialReaction(emoji: string): boolean {
  const base = emoji.replace(/\uFE0F/g, "");
  return base === "👍" || base === "❤";
}

export function getReactionCost(
  target: ReactionTarget,
  emoji: string,
  isSelf = false,
): ReactionCost {
  if (!isSpecialReaction(emoji)) {
    return { coins: 20, authorReward: 0, special: false };
  }

  if (target === "post") {
    return {
      coins: 45,
      authorReward: isSelf ? 0 : 24,
      special: true,
    };
  }

  return {
    coins: 35,
    authorReward: isSelf ? 0 : 16,
    special: true,
  };
}

export function reactionActionTitle(
  target: ReactionTarget,
  emoji: string,
  active: boolean,
  isSelf = false,
): string {
  if (active) return UI.reactions.activeTitle(emoji);

  const cost = getReactionCost(target, emoji, isSelf);
  return UI.reactions.inactiveTitle(emoji, cost.coins, cost.authorReward);
}

export function resolveReactionActive(
  result: unknown,
  fallback: boolean,
): boolean {
  if (!result || typeof result !== "object") return fallback;

  const record = result as Record<string, unknown>;
  for (const key of ["reacted", "active", "added"]) {
    if (typeof record[key] === "boolean") return record[key];
  }

  if (typeof record.type === "string") {
    const type = record.type.trim().toLowerCase();
    if (
      [
        "add",
        "added",
        "create",
        "created",
        "active",
        "react",
        "reacted",
      ].includes(type)
    ) {
      return true;
    }
    if (
      [
        "remove",
        "removed",
        "delete",
        "deleted",
        "cancel",
        "cancelled",
        "canceled",
        "inactive",
        "unreact",
        "unreacted",
      ].includes(type)
    ) {
      return false;
    }
  }

  return fallback;
}

export function reactionEmojiValues(
  reactions: ReactionChoice[] | undefined,
): string[] {
  return (reactions ?? [])
    .map(reactionEmoji)
    .filter((emoji): emoji is string => Boolean(emoji));
}

export function hasMyReaction(
  myReactions: ReactionChoice[] | undefined,
  summary: CommentReaction[] | undefined,
  emoji: string,
): boolean {
  return (
    reactionEmojiValues(myReactions).includes(emoji) ||
    (summary ?? []).some(
      (reaction) => reaction.emoji === emoji && reaction.mine === true,
    )
  );
}

export function toggleReactionState(
  summary: CommentReaction[] | undefined,
  myReactions: ReactionChoice[] | undefined,
  emoji: string,
): {
  active: boolean;
  summary: CommentReaction[];
  myReactions: ReactionChoice[];
} {
  const wasActive = hasMyReaction(myReactions, summary, emoji);
  const currentSummary = summary ?? [];
  const currentMyReactions = myReactions ?? [];

  if (wasActive) {
    const nextSummary = currentSummary.flatMap((reaction) => {
      if (reaction.emoji !== emoji) return [reaction];
      const count = typeof reaction.count === "number" ? reaction.count : 1;
      return count > 1 ? [{ ...reaction, count: count - 1, mine: false }] : [];
    });
    const nextMyReactions = currentMyReactions.filter(
      (item) => reactionEmoji(item) !== emoji,
    );
    return {
      active: false,
      summary: nextSummary,
      myReactions: nextMyReactions,
    };
  }

  let found = false;
  const nextSummary = currentSummary.map((reaction) => {
    if (reaction.emoji !== emoji) return reaction;
    found = true;
    return {
      ...reaction,
      count: (reaction.count ?? 0) + 1,
      mine: true,
    };
  });
  if (!found) nextSummary.push({ emoji, count: 1, mine: true });

  return {
    active: true,
    summary: nextSummary,
    myReactions: [...currentMyReactions, emoji],
  };
}

export function recommendedEmojis(
  ...lists: Array<string[] | undefined>
): string[] {
  const seen = new Set<string>();
  const result: string[] = [];

  for (const list of lists) {
    for (const raw of list ?? []) {
      const emoji = raw.trim();
      if (!emoji || emoji.length > 16 || seen.has(emoji)) continue;
      seen.add(emoji);
      result.push(emoji);
    }
  }

  return result.length > 0 ? result : ["👍", "❤️"];
}
