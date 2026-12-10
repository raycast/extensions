import { List } from "@raycast/api";
import { useFrecencySorting } from "@raycast/utils";
import {
  availableBalanceCards,
  brandCards,
  captchaCards,
  cards,
  countryCards,
  declinedCards,
  disputedCards,
  fraudulentCards,
  pinCards,
  refundedCards,
  secureCards,
} from "@src/data/cards";
import type { Card as CardType } from "@src/data/cards";
import Card from "@src/components/card";
import { createCardKey, supportsFillCheckout } from "@src/lib/checkout";

const CAN_FILL_CHECKOUT = supportsFillCheckout(process.platform);

const SECTIONS: { title: string; cards: CardType[] }[] = [
  { title: "Brand", cards: brandCards },
  { title: "Country", cards: countryCards },
  { title: "Declined", cards: declinedCards },
  { title: "Fraudulent", cards: fraudulentCards },
  { title: "Disputed", cards: disputedCards },
  { title: "Refunded", cards: refundedCards },
  { title: "Available Balance", cards: availableBalanceCards },
  { title: "3D Secure", cards: secureCards },
  { title: "Captcha", cards: captchaCards },
  { title: "PIN", cards: pinCards },
];

/**
 * Fill Checkout - Browse and autofill Stripe test cards into checkout forms.
 *
 * Features:
 * - Favorites section showing top 3 most-used cards
 * - Categorized test cards: Brand, Country, Declined, Fraudulent, Disputed, Refunded
 * - Special testing scenarios: Available Balance, 3D Secure, Captcha, PIN
 * - Frecency-based sorting (frequency + recency) for personalized card suggestions
 * - On macOS, types the card into the focused checkout form; elsewhere, copies the card number
 *
 * Useful for quickly testing various payment scenarios during development.
 */
const FillCheckout = () => {
  const {
    data: favoriteCards,
    visitItem,
    resetRanking,
  } = useFrecencySorting<CardType>(cards, {
    key: (card) => createCardKey(card),
  });

  return (
    <List searchBarPlaceholder={CAN_FILL_CHECKOUT ? "Search test cards..." : "Search test cards to copy..."}>
      <List.Section
        key="favorites"
        title="Favorites"
        subtitle={CAN_FILL_CHECKOUT ? undefined : "Filling the checkout form needs macOS; copy the card number instead"}
      >
        {favoriteCards.slice(0, 3).map((card) => (
          <Card key={createCardKey(card)} card={card} showCategory visitItem={visitItem} resetRanking={resetRanking} />
        ))}
      </List.Section>

      {SECTIONS.map((section) => (
        <List.Section key={section.title} title={section.title} subtitle={section.cards.length.toString()}>
          {section.cards.map((card) => (
            <Card key={createCardKey(card)} card={card} visitItem={visitItem} resetRanking={resetRanking} />
          ))}
        </List.Section>
      ))}
    </List>
  );
};

export default FillCheckout;
