import {
  Action,
  ActionPanel,
  Icon,
  Keyboard,
  List,
  showToast,
  Toast,
} from "@raycast/api";
import { Effect, Result } from "effect";
import {
  type Dispatch,
  type SetStateAction,
  useCallback,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  type CardSearchInput,
  type CardsResponse,
  type RaycastCard,
  runTeak,
  searchCards,
  setCardFavorite,
} from "../lib/api";
import { teakAtomFamily, useTeakRead } from "../lib/atoms";
import { failureMessage } from "../lib/cardActions";
import { getCardTitle } from "../lib/cardDetailModel";
import { getCardListIcon } from "../lib/cardIcons";
import {
  removeCardById,
  type UpsertOptions,
  upsertCard,
} from "../lib/cardListState";
import { TEAK_HOME_URL } from "../lib/constants";
import {
  HIDDEN_CARDS_HINT,
  isHiddenTag,
  searchNamesHiddenTag,
  shouldCheckForHiddenCards,
} from "../lib/hiddenTags";
import {
  applyArchivedFilter,
  applySortFilter,
  applySuggestion,
  applyTagFilter,
  applyTrashedFilter,
  applyTypeFilter,
  clearSearchFilters,
  parseSearchFilters,
  toApiQuery,
} from "../lib/searchFilters";
import { newShuffleSeed } from "../lib/shuffleSeed";
import { useHiddenCardsHint } from "../lib/useHiddenCardsHint";
import { useAccountText } from "../lib/useAccountText";
import { useTeakAuth } from "../lib/useTeakAuth";
import { AccountActions } from "./AccountActions";
import { CardListActions } from "./CardListActions";
import { CardTypeDropdown } from "./CardTypeDropdown";
import { getCardAccessories, getCardSubtitle } from "./cardListItem";
import { SignInDetail } from "./SignInDetail";

const PAGE_SIZE = 50;

const firstPageAtom = teakAtomFamily((search: string) =>
  searchCards(JSON.parse(search) as CardSearchInput),
);

export type CardsScope = Pick<
  CardSearchInput,
  "favorited" | "folder" | "similarTo" | "tag"
>;

interface CardsListCommandProps {
  canSaveSmartFolder?: boolean;
  emptyDescription: string;
  emptyIcon: Icon;
  emptyTitle: string;
  navigationTitle?: string;
  removeTagFilterFromList?: boolean;
  removeUnfavoritedFromList?: boolean;
  scope?: CardsScope;
  scopeTag?: string;
  searchBarPlaceholder: string;
  sectionTitle: string;
  serverOrder?: boolean;
}

interface ListView extends Omit<UpsertOptions, "insertIndex"> {
  readonly search: string;
  readonly trashed: boolean;
}

interface ShownCards {
  readonly answer: CardsResponse | null | undefined;
  readonly items: RaycastCard[];
  readonly nextCursor: string | null;
  readonly view: ListView;
}

const countLabel = (count: number, hasMore: boolean): string =>
  `${count}${hasMore ? "+" : ""} card${count === 1 && !hasMore ? "" : "s"}`;

export function CardsListCommand(props: CardsListCommandProps) {
  const [query, setQuery] = useAccountText();
  const {
    account,
    isAuthenticated,
    error: authError,
    isLoading: isCheckingAuth,
    refresh: refreshAuth,
  } = useTeakAuth();

  if (isCheckingAuth) {
    return (
      <List
        isLoading
        navigationTitle={props.navigationTitle}
        onSearchTextChange={setQuery}
        searchBarPlaceholder={props.searchBarPlaceholder}
        searchText={query}
      />
    );
  }

  if (!isAuthenticated) {
    return <SignInDetail error={authError} onSignedIn={refreshAuth} />;
  }

  return (
    <CardsList
      {...props}
      // Another account's list is a new one: what the last one's cards are
      // still waiting for can't reach it.
      key={account}
      query={query}
      refreshAuth={refreshAuth}
      setQuery={setQuery}
    />
  );
}

function CardsList({
  canSaveSmartFolder = false,
  emptyDescription,
  emptyIcon,
  emptyTitle,
  navigationTitle,
  query,
  refreshAuth,
  removeTagFilterFromList = false,
  removeUnfavoritedFromList = false,
  scope,
  scopeTag,
  searchBarPlaceholder,
  sectionTitle,
  serverOrder = false,
  setQuery,
}: CardsListCommandProps & {
  query: string;
  refreshAuth: () => void;
  setQuery: Dispatch<SetStateAction<string>>;
}) {
  const [shuffleSeed, setShuffleSeed] = useState(newShuffleSeed);
  const [loadingMore, setLoadingMore] = useState(false);
  const removedAt = useRef(new Map<string, number>());
  const goneIds = useRef(new Set<string>());

  const parsedFilters = useMemo(() => parseSearchFilters(query), [query]);
  const requestInput = useMemo<CardSearchInput>(
    () => ({
      archived: parsedFilters.archived ? "only" : undefined,
      createdAfter: parsedFilters.createdAfter,
      createdBefore: parsedFilters.createdBefore,
      favorited:
        removeUnfavoritedFromList || parsedFilters.favorited ? true : undefined,
      hex: parsedFilters.hex,
      hue: parsedFilters.hue,
      limit: PAGE_SIZE,
      query: toApiQuery(parsedFilters),
      shuffleSeed: parsedFilters.sort === "shuffle" ? shuffleSeed : undefined,
      sort:
        parsedFilters.sort ??
        (serverOrder || parsedFilters.like ? undefined : "newest"),
      style: parsedFilters.style,
      tag: parsedFilters.tag,
      trashed: parsedFilters.trashed,
      type: parsedFilters.type,
      ...scope,
    }),
    [parsedFilters, removeUnfavoritedFromList, scope, serverOrder, shuffleSeed],
  );

  const search = JSON.stringify(requestInput);
  const inTrash = Boolean(parsedFilters.trashed);
  const showsHiddenCards =
    searchNamesHiddenTag(parsedFilters) || isHiddenTag(scopeTag);
  const archivedView = Boolean(parsedFilters.archived);
  let doneView: "done" | "todo" | undefined;
  if (parsedFilters.done) {
    doneView = "done";
  } else if (parsedFilters.todo) {
    doneView = "todo";
  }
  // What the list shows, kept with its cards: a change can be answered after
  // another search, or Trash, has taken its place.
  const view: ListView = {
    archivedView: inTrash ? undefined : archivedView,
    doneView,
    removeWhenHidden: !showsHiddenCards,
    removeWhenUnfavorited: removeUnfavoritedFromList,
    search,
    trashed: inTrash,
  };

  const firstPage = useTeakRead(firstPageAtom(search));
  const error = firstPage.error;
  const isLoading = firstPage.isLoading || loadingMore;

  const answer = error ? null : firstPage.data;
  const [shown, setShown] = useState<ShownCards>({
    answer: undefined,
    items: [],
    nextCursor: null,
    view,
  });
  if (answer !== undefined && answer !== shown.answer) {
    removedAt.current.clear();
    for (const card of answer?.items ?? []) {
      goneIds.current.delete(card.id);
    }
    setShown({
      answer,
      items: answer?.items ?? [],
      nextCursor: answer?.nextCursor ?? null,
      view,
    });
  }
  const { nextCursor } = shown;
  // Trash has its own actions, so while it loads, or the library after it,
  // the cards of the other one don't show.
  const items = shown.view.trashed === inTrash ? shown.items : [];
  // The list on screen, so a page asked for by an earlier one can tell.
  const onScreen = useRef({
    answer: shown.answer,
    reload: firstPage.reload,
    requestInput,
    search: shown.view.search,
    trashed: shown.view.trashed,
  });
  onScreen.current = {
    answer: shown.answer,
    reload: firstPage.reload,
    requestInput,
    search: shown.view.search,
    trashed: shown.view.trashed,
  };
  const similarity = shown.answer?.similarity;
  const suggestion = shown.answer?.didYouMean;

  const loadMore = useCallback(
    () =>
      runTeak(
        Effect.gen(function* () {
          if (!nextCursor || isLoading) {
            return;
          }
          const from = shown.answer;
          setLoadingMore(true);
          yield* Effect.gen(function* () {
            const outcome = yield* Effect.result(
              searchCards({ ...requestInput, cursor: nextCursor }),
            );
            if (
              onScreen.current.answer !== from ||
              onScreen.current.requestInput !== requestInput
            ) {
              return;
            }
            if (Result.isSuccess(outcome)) {
              const response = outcome.success;
              for (const card of response.items) {
                goneIds.current.delete(card.id);
              }
              setShown((previous) => {
                if (previous.answer !== from) {
                  return previous;
                }
                const seen = new Set(previous.items.map((card) => card.id));
                return {
                  ...previous,
                  items: [
                    ...previous.items,
                    ...response.items.filter((card) => !seen.has(card.id)),
                  ],
                  nextCursor: response.nextCursor,
                };
              });
            } else {
              const requestError = outcome.failure;
              yield* Effect.promise(() =>
                showToast({
                  message: failureMessage(requestError),
                  style: Toast.Style.Failure,
                  title: "Couldn't load more cards",
                }),
              );
            }
          }).pipe(
            Effect.ensuring(
              Effect.sync(() => {
                setLoadingMore(false);
              }),
            ),
          );
        }),
        "interactive",
      ),
    [isLoading, nextCursor, requestInput, shown.answer],
  );

  // The list the cards on screen, and so these handlers, belong to.
  const { search: ownSearch, trashed: ownTrashed } = shown.view;

  const handleCardUpdated = useCallback(
    (next: RaycastCard) => {
      if (goneIds.current.has(next.id)) {
        return;
      }
      setShown((previous) => {
        const { items: cards, view: current } = previous;
        const index = cards.findIndex((card) => card.id === next.id);
        if (
          (current.trashed && !next.isDeleted) ||
          (index === -1 && current.search !== ownSearch)
        ) {
          return previous;
        }
        const updated =
          next.isDeleted && !current.trashed
            ? removeCardById(cards, next.id).cards
            : upsertCard(cards, next, {
                ...current,
                insertIndex: removedAt.current.get(next.id),
              });
        if (index !== -1 && !updated.some((card) => card.id === next.id)) {
          removedAt.current.set(next.id, index);
        } else {
          removedAt.current.delete(next.id);
        }
        return { ...previous, items: updated };
      });
    },
    [ownSearch],
  );

  const removeCard = useCallback((cardId: string) => {
    setShown((previous) => {
      const index = previous.items.findIndex((card) => card.id === cardId);
      if (index !== -1) {
        removedAt.current.set(cardId, index);
      }
      return {
        ...previous,
        items: removeCardById(previous.items, cardId).cards,
      };
    });
  }, []);

  const handleCardRemoved = useCallback(
    (cardId: string) => {
      // Leaving Trash puts a card in the library, and the other way round.
      if (onScreen.current.trashed !== ownTrashed) {
        return;
      }
      goneIds.current.add(cardId);
      removeCard(cardId);
    },
    [ownTrashed, removeCard],
  );

  const handleCardRestored = useCallback(
    (card: RaycastCard) => {
      goneIds.current.delete(card.id);
      if (onScreen.current.trashed) {
        removeCard(card.id);
      } else if (onScreen.current.search === ownSearch) {
        handleCardUpdated(card);
      } else {
        // Only Teak knows if the card belongs in the search shown now.
        onScreen.current.reload();
      }
    },
    [handleCardUpdated, ownSearch, removeCard],
  );

  const handleFilterByTag = useCallback(
    (tag: string) => {
      setQuery((previous) => applyTagFilter(previous, tag));
    },
    [setQuery],
  );

  const handleShuffle = useCallback(() => {
    setShuffleSeed(newShuffleSeed());
    setQuery((previous) => applySortFilter(previous, "shuffle"));
  }, [setQuery]);

  const handleToggleFavorite = useCallback(
    (card: RaycastCard) =>
      runTeak(
        Effect.gen(function* () {
          const previousState = card.isFavorited;
          handleCardUpdated({ ...card, isFavorited: !previousState });

          const outcome = yield* Effect.result(
            setCardFavorite(card.id, !previousState),
          );
          if (Result.isSuccess(outcome)) {
            handleCardUpdated(outcome.success);
          } else {
            const error = outcome.failure;
            handleCardUpdated(card);
            yield* Effect.promise(() =>
              showToast({
                message: failureMessage(error),
                style: Toast.Style.Failure,
                title: "Favorite update failed",
              }),
            );
          }
        }),
        "interactive",
      ),
    [handleCardUpdated],
  );

  const showHiddenCardsHint = useHiddenCardsHint(
    !(isLoading || error) &&
      items.length === 0 &&
      shouldCheckForHiddenCards(parsedFilters),
  );

  const isFiltered = Boolean(parsedFilters.rawQuery.trim());
  let title = isFiltered ? "Results" : sectionTitle;
  let empty = isFiltered
    ? {
        description: "Try a different keyword or clear your filters.",
        icon: emptyIcon,
        title: "No matching cards",
      }
    : { description: emptyDescription, icon: emptyIcon, title: emptyTitle };
  if (archivedView && !inTrash) {
    title = "Archive";
    empty = {
      description: "Cards you archive stay here, out of your library.",
      icon: Icon.Box,
      title: "Nothing archived",
    };
  }
  if (inTrash) {
    title = "Trash";
    empty = {
      description: "Cards you move to Trash show up here for 30 days.",
      icon: Icon.Trash,
      title: "Trash is empty",
    };
  }
  if (similarity === "pending") {
    empty = {
      description: "Teak is still reading this card. Try again in a moment.",
      icon: Icon.Clock,
      title: "Finding similar cards",
    };
  } else if (similarity === "unavailable") {
    empty = {
      description: "The card is in Trash or no longer exists.",
      icon: Icon.ExclamationMark,
      title: "No similar cards",
    };
  }
  if (suggestion) {
    empty = { ...empty, description: `Did you mean "${suggestion}"?` };
  }
  if (showHiddenCardsHint) {
    empty = { ...empty, description: HIDDEN_CARDS_HINT };
  }

  const hasMore = Boolean(nextCursor);
  const subtitle =
    items.length > 0
      ? [
          countLabel(items.length, hasMore),
          inTrash ? "emptied after 30 days" : undefined,
        ]
          .filter(Boolean)
          .join(" · ")
      : undefined;

  const recoveryActions = (
    <>
      <ActionPanel.Section>
        {inTrash ? (
          <Action
            icon={Icon.ArrowLeft}
            onAction={() =>
              setQuery((previous) => applyTrashedFilter(previous, undefined))
            }
            title="Leave Trash"
          />
        ) : null}
        {suggestion ? (
          <Action
            icon={Icon.MagnifyingGlass}
            onAction={() =>
              setQuery((previous) =>
                applySuggestion(previous, requestInput.query ?? "", suggestion),
              )
            }
            title={`Search for "${suggestion}"`}
          />
        ) : null}
        {archivedView && !inTrash ? (
          <Action
            icon={Icon.ArrowLeft}
            onAction={() =>
              setQuery((previous) => applyArchivedFilter(previous, undefined))
            }
            title="Leave Archive"
          />
        ) : null}
        {parsedFilters.hasExplicitFilters ? (
          <Action
            icon={Icon.XMarkCircle}
            onAction={() =>
              setQuery((previous) => clearSearchFilters(previous))
            }
            title="Clear Filters"
          />
        ) : null}
        <Action
          icon={Icon.ArrowClockwise}
          onAction={firstPage.reload}
          shortcut={Keyboard.Shortcut.Common.Refresh}
          title="Reload"
        />
        <Action.OpenInBrowser
          shortcut={Keyboard.Shortcut.Common.Open}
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
      navigationTitle={navigationTitle}
      onSearchTextChange={setQuery}
      pagination={{
        hasMore,
        onLoadMore: () => void loadMore(),
        pageSize: PAGE_SIZE,
      }}
      searchBarAccessory={
        <CardTypeDropdown
          onChange={(type) =>
            setQuery((previous) => applyTypeFilter(previous, type))
          }
          type={parsedFilters.type}
        />
      }
      searchBarPlaceholder={searchBarPlaceholder}
      searchText={query}
      throttle
    >
      {error ? (
        <List.EmptyView
          actions={<ActionPanel>{recoveryActions}</ActionPanel>}
          description="Check your connection, then reload."
          icon={Icon.ExclamationMark}
          title={error}
        />
      ) : null}

      <List.Section subtitle={subtitle} title={title}>
        {items.map((card) => (
          <List.Item
            accessories={getCardAccessories(card, {
              inArchive: archivedView && !inTrash,
              inFavorites: removeUnfavoritedFromList,
            })}
            actions={
              <CardListActions
                canSaveSmartFolder={canSaveSmartFolder}
                card={card}
                filters={parsedFilters}
                inTrash={inTrash}
                keepNewestSort={serverOrder}
                onCardRemoved={handleCardRemoved}
                onCardRestored={handleCardRestored}
                onCardUpdated={handleCardUpdated}
                onFilterByTag={handleFilterByTag}
                onQueryChange={setQuery}
                onShuffle={handleShuffle}
                onSignedOut={refreshAuth}
                onToggleFavorite={(next) => void handleToggleFavorite(next)}
                removeTagFilterFromList={removeTagFilterFromList}
                showFavoritesFilter={!removeUnfavoritedFromList}
              />
            }
            icon={getCardListIcon(card)}
            id={card.id}
            key={card.id}
            subtitle={getCardSubtitle(card)}
            title={getCardTitle(card)}
          />
        ))}
      </List.Section>

      {!(isLoading || error) && items.length === 0 ? (
        <List.EmptyView
          actions={<ActionPanel>{recoveryActions}</ActionPanel>}
          description={empty.description}
          icon={empty.icon}
          title={empty.title}
        />
      ) : null}
    </List>
  );
}
