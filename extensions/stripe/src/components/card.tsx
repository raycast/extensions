import { Action, ActionPanel, closeMainWindow, Color, Icon, List } from "@raycast/api";
import { runAppleScript, showFailureToast } from "@raycast/utils";
import type { Card as CardType } from "@src/data/cards";
import { createAppleScriptArguments, FILL_CHECKOUT_APPLE_SCRIPT, supportsFillCheckout } from "@src/lib/checkout";

const CAN_FILL_CHECKOUT = supportsFillCheckout(process.platform);

/**
 * Props for the Card component.
 */
type CardProps = {
  /** The test card to display */
  card: CardType;
  /** Whether to show the card category in the subtitle */
  showCategory?: boolean;
  /** Callback when card is used (for ranking) */
  visitItem: (card: CardType) => Promise<void> | void;
  /** Callback to reset card's usage ranking */
  resetRanking: (card: CardType) => Promise<void> | void;
};

/**
 * Card - List item displaying a Stripe test card.
 *
 * Shows test card details with actions to:
 * - Autofill card into the focused checkout form (macOS only: it types with AppleScript)
 * - Copy card number to clipboard (the primary action on other platforms)
 * - View card documentation
 * - Reset usage ranking
 *
 * Cards are ranked by usage frequency for quick access to commonly used test cards.
 */
const Card = ({ card, showCategory = false, visitItem, resetRanking }: CardProps) => {
  const fillCheckout = async () => {
    try {
      await visitItem(card);
      await closeMainWindow();
      await runAppleScript(FILL_CHECKOUT_APPLE_SCRIPT, createAppleScriptArguments(card));
    } catch (error) {
      await showFailureToast(error, { title: "Failed to fill checkout" });
    }
  };

  return (
    <List.Item
      title={card.name}
      subtitle={showCategory ? card.category : undefined}
      icon={Icon.CreditCard}
      accessories={[
        {
          tag: {
            value: card.number,
            color: Color.SecondaryText,
          },
        },
      ]}
      actions={
        <ActionPanel>
          {CAN_FILL_CHECKOUT && <Action title="Fill Checkout" icon={Icon.Cart} onAction={fillCheckout} />}

          <Action.CopyToClipboard title="Copy Card Number" content={card.number} onCopy={() => visitItem(card)} />

          <Action.OpenInBrowser
            title="View Documentation"
            url={card.link}
            icon={Icon.Book}
            onOpen={() => visitItem(card)}
          />

          <Action title="Reset Ranking" icon={Icon.ArrowCounterClockwise} onAction={() => resetRanking(card)} />
        </ActionPanel>
      }
    />
  );
};

export default Card;
