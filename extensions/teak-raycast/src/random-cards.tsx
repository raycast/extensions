import {
  Action,
  ActionPanel,
  Icon,
  Keyboard,
  List,
  showToast,
  Toast,
} from "@raycast/api";
import { useCallback, useMemo, useRef, useState } from "react";
import { AccountActions } from "./components/AccountActions";
import { CardDetail } from "./components/CardDetail";
import { getCardAccessories, getCardSubtitle } from "./components/cardListItem";
import { SignInDetail } from "./components/SignInDetail";
import { SimilarCardsView } from "./components/SimilarCardsView";
import { type RaycastCard, searchCards } from "./lib/api";
import { teakAtomFamily, useTeakRead } from "./lib/atoms";
import { archiveCard } from "./lib/cardActions";
import {
  getCardTitle,
  getOpenableUrl,
  getTeakUrl,
} from "./lib/cardDetailModel";
import { getCardListIcon } from "./lib/cardIcons";
import { TEAK_HOME_URL } from "./lib/constants";
import { newShuffleSeed } from "./lib/shuffleSeed";
import { useTeakAuth } from "./lib/useTeakAuth";

const DECK_SIZE = 20;

const deckAtom = teakAtomFamily((seed: number) =>
  searchCards({ limit: DECK_SIZE, shuffleSeed: seed, sort: "shuffle" }),
);

interface DeckChanges {
  added: RaycastCard[];
  changed: ReadonlyMap<string, RaycastCard>;
  removed: ReadonlySet<string>;
}

const NO_CHANGES: DeckChanges = {
  added: [],
  changed: new Map(),
  removed: new Set(),
};

export default function RandomCardsCommand() {
  const {
    account,
    isAuthenticated,
    error: authError,
    isLoading: isCheckingAuth,
    refresh: refreshAuth,
  } = useTeakAuth();

  if (isCheckingAuth) {
    return (
      <List isLoading searchBarPlaceholder="Revisit a few cards you saved" />
    );
  }

  if (!isAuthenticated) {
    return <SignInDetail error={authError} onSignedIn={refreshAuth} />;
  }

  return <RandomDeck key={account} refreshAuth={refreshAuth} />;
}

function RandomDeck({ refreshAuth }: { refreshAuth: () => void }) {
  const [seed, setSeed] = useState(newShuffleSeed);
  const [changes, setChanges] = useState(NO_CHANGES);
  const deck = useTeakRead(deckAtom(seed));
  const { error, isLoading } = deck;
  // Cards kept, trashed or gone in any deck. A late save for one doesn't
  // deal it again; only Undo from Move to Trash does, or a deck that deals it.
  const goneIds = useRef(new Set<string>());
  const dealtCards = useMemo(
    () => (error ? [] : (deck.data?.items ?? [])),
    [deck.data, error],
  );
  const dealt = dealtCards.length;
  const dealtIds = useMemo(
    () => new Set(dealtCards.map((card) => card.id)),
    [dealtCards],
  );
  const cards = useMemo(() => {
    const shown = dealtCards
      .map((card) => changes.changed.get(card.id) ?? card)
      .filter((card) => !changes.removed.has(card.id));
    const saved = changes.added.filter(
      (card) => !(dealtIds.has(card.id) || changes.removed.has(card.id)),
    );
    return [...saved, ...shown];
  }, [changes, dealtCards, dealtIds]);

  const remove = useCallback((cardId: string) => {
    setChanges((previous) => ({
      ...previous,
      removed: new Set(previous.removed).add(cardId),
    }));
  }, []);

  const handleRemoved = useCallback(
    (cardId: string) => {
      goneIds.current.add(cardId);
      remove(cardId);
    },
    [remove],
  );

  const handleUpdated = useCallback(
    (next: RaycastCard) => {
      if (goneIds.current.has(next.id) && !dealtIds.has(next.id)) {
        return;
      }
      if (next.isArchived || next.isDeleted || next.isHidden) {
        remove(next.id);
        return;
      }
      setChanges((previous) => {
        if (previous.removed.has(next.id) && goneIds.current.has(next.id)) {
          return previous;
        }
        const removed = new Set(previous.removed);
        removed.delete(next.id);
        return {
          added:
            dealtIds.has(next.id) ||
            previous.added.some((card) => card.id === next.id)
              ? previous.added.map((card) =>
                  card.id === next.id ? next : card,
                )
              : [next, ...previous.added],
          changed: new Map(previous.changed).set(next.id, next),
          removed,
        };
      });
    },
    [dealtIds, remove],
  );

  const handleRestored = useCallback(
    (card: RaycastCard) => {
      goneIds.current.delete(card.id);
      handleUpdated(card);
    },
    [handleUpdated],
  );

  // Archive marks the card gone so a late save can't deal it again; its Undo
  // answers with the card unarchived, which restores it.
  const handleArchiveChange = useCallback(
    (next: RaycastCard) => {
      if (next.isArchived) {
        handleRemoved(next.id);
      } else {
        handleRestored(next);
      }
    },
    [handleRemoved, handleRestored],
  );

  const handleKeep = useCallback(
    (card: RaycastCard) => {
      handleRemoved(card.id);
      return showToast({ style: Toast.Style.Success, title: "Kept" });
    },
    [handleRemoved],
  );

  const reshuffle = () => {
    setChanges(NO_CHANGES);
    setSeed(newShuffleSeed());
  };
  const deckActions = (
    <>
      <ActionPanel.Section>
        <Action
          icon={Icon.Shuffle}
          onAction={reshuffle}
          shortcut={Keyboard.Shortcut.Common.Refresh}
          title="Shuffle Again"
        />
        <Action.OpenInBrowser
          icon={Icon.AppWindow}
          title="Open Teak"
          url={TEAK_HOME_URL}
        />
      </ActionPanel.Section>
      <AccountActions onSignedOut={refreshAuth} />
    </>
  );

  return (
    <List
      isLoading={isLoading}
      searchBarPlaceholder="Revisit a few cards you saved"
    >
      {error ? (
        <List.EmptyView
          actions={<ActionPanel>{deckActions}</ActionPanel>}
          description="Check your connection, then shuffle again."
          icon={Icon.ExclamationMark}
          title={error}
        />
      ) : null}
      {!(error || isLoading) && cards.length === 0 ? (
        <List.EmptyView
          actions={<ActionPanel>{deckActions}</ActionPanel>}
          description={
            dealt > 0
              ? "You've gone through this set. Shuffle for another."
              : "Save a few cards to Teak, then come back to revisit them."
          }
          icon={Icon.Shuffle}
          title={
            dealt > 0 ? "Nothing left to revisit" : "No cards to shuffle yet"
          }
        />
      ) : null}
      <List.Section
        subtitle={
          cards.length > 0 ? `${cards.length} of ${dealt} left` : undefined
        }
        title="Shuffled"
      >
        {cards.map((card) => {
          const openableUrl = getOpenableUrl(card);
          return (
            <List.Item
              accessories={getCardAccessories(card)}
              actions={
                <ActionPanel title={getCardTitle(card, 40)}>
                  <ActionPanel.Section>
                    <Action
                      icon={Icon.Checkmark}
                      onAction={() => void handleKeep(card)}
                      title="Keep"
                    />
                    <Action
                      icon={Icon.Box}
                      onAction={() =>
                        void archiveCard(card, handleArchiveChange)
                      }
                      shortcut={{ modifiers: ["cmd", "shift"], key: "a" }}
                      title="Archive"
                    />
                  </ActionPanel.Section>
                  <ActionPanel.Section>
                    <Action.Push
                      icon={Icon.Sidebar}
                      shortcut={{ modifiers: ["cmd"], key: "return" }}
                      target={
                        <CardDetail
                          card={card}
                          onCardDeleted={handleRemoved}
                          onCardRestored={handleRestored}
                          onCardUpdated={handleUpdated}
                          onNavigateBackAfterDelete={() => undefined}
                          onSignedOut={refreshAuth}
                        />
                      }
                      title="View Card"
                    />
                    {openableUrl ? (
                      <Action.OpenInBrowser
                        shortcut={{
                          modifiers: ["cmd", "shift"],
                          key: "return",
                        }}
                        title="Open URL"
                        url={openableUrl}
                      />
                    ) : null}
                    <Action.OpenInBrowser
                      icon={Icon.AppWindow}
                      shortcut={Keyboard.Shortcut.Common.Open}
                      title="Open in Teak"
                      url={getTeakUrl(card)}
                    />
                    <Action.Push
                      icon={Icon.Stars}
                      shortcut={{ modifiers: ["cmd", "shift"], key: "s" }}
                      target={
                        <SimilarCardsView
                          cardId={card.id}
                          title={getCardTitle(card)}
                        />
                      }
                      title="More Like This"
                    />
                  </ActionPanel.Section>
                  {deckActions}
                </ActionPanel>
              }
              icon={getCardListIcon(card)}
              key={card.id}
              subtitle={getCardSubtitle(card)}
              title={getCardTitle(card)}
            />
          );
        })}
      </List.Section>
    </List>
  );
}
