import { Action, ActionPanel, Alert, confirmAlert, Icon } from "@raycast/api";

import { getReactionCost, type ReactionTarget } from "../lib/reactions";
import { UI } from "../lib/strings";

interface ReactionActionsProps {
  emojis: string[];
  isActive: (emoji: string) => boolean;
  getTitle?: (emoji: string) => string;
  onSelect: (emoji: string) => void | Promise<void>;
}

interface ConfirmReactionOptions {
  active: boolean;
  emoji: string;
  isSelf?: boolean;
  target: ReactionTarget;
  targetLabel: string;
}

export async function confirmReactionAction({
  active,
  emoji,
  isSelf = false,
  target,
  targetLabel,
}: ConfirmReactionOptions): Promise<boolean> {
  if (active) {
    return confirmAlert({
      title: UI.reactions.removeTitle,
      message: UI.reactions.removeMessage(targetLabel, emoji),
      primaryAction: {
        title: UI.reactions.removeConfirm,
        style: Alert.ActionStyle.Destructive,
      },
      dismissAction: {
        title: UI.reactions.removeDismiss,
        style: Alert.ActionStyle.Cancel,
      },
    });
  }

  const cost = getReactionCost(target, emoji, isSelf);
  const rewardNote = cost.special
    ? cost.authorReward > 0
      ? UI.reactions.noteAuthorReward(cost.authorReward)
      : UI.reactions.noteSelf
    : UI.reactions.noteStandard;

  return confirmAlert({
    title: UI.reactions.addTitle,
    message: UI.reactions.addMessage(
      targetLabel,
      emoji,
      cost.coins,
      rewardNote,
    ),
    primaryAction: {
      title: UI.reactions.addConfirm(cost.coins),
      style: Alert.ActionStyle.Destructive,
    },
    dismissAction: {
      title: UI.reactions.addDismiss,
      style: Alert.ActionStyle.Cancel,
    },
  });
}

export function ReactionActions({
  emojis,
  isActive,
  getTitle,
  onSelect,
}: ReactionActionsProps) {
  if (emojis.length === 0) return null;

  return (
    <ActionPanel.Submenu title={UI.reactions.submenu} icon={Icon.Emoji}>
      {emojis.map((emoji) => (
        <Action
          key={emoji}
          title={
            getTitle?.(emoji) ??
            (isActive(emoji) ? UI.reactions.activeFallback(emoji) : emoji)
          }
          onAction={() => onSelect(emoji)}
        />
      ))}
    </ActionPanel.Submenu>
  );
}
