import {
  Action,
  ActionPanel,
  Form,
  Icon,
  Keyboard,
  useNavigation,
} from "@raycast/api";
import { FormValidation, showFailureToast, useForm } from "@raycast/utils";
import { useRef } from "react";
import { z } from "zod";
import { EditApiKey } from "./actions";
import { selectFeeds, useEntitledFeeds } from "./catalog";
import { MAX_FEEDS } from "./consts";
import type { UpdateWatchlists, Watchlist, Watchlists } from "./watchlistStore";
import { saveList } from "./watchlistStore";

type Props = {
  editing?: Watchlist;
  save: (update: UpdateWatchlists) => Promise<Watchlists>;
};

export function WatchlistForm({ editing, save }: Props) {
  const { pop } = useNavigation();
  const { data: feeds, error, isLoading, revalidate } = useEntitledFeeds();
  // Saved feeds the current key can't access stay listed so they can be kept or removed.
  const options = [
    ...(feeds ?? []),
    ...(editing?.feeds.filter(
      (saved) =>
        !feeds?.some((feed) => feed.pyth_lazer_id === saved.pyth_lazer_id),
    ) ?? []),
  ];
  const savedName = useRef(editing?.name);
  const lastSave = useRef(Promise.resolve(true));
  const { handleSubmit, itemProps, setValidationError, values } = useForm<{
    name: string;
    feeds: string[];
  }>({
    initialValues: {
      feeds: editing?.feeds.map((feed) => String(feed.pyth_lazer_id)) ?? [],
      name: editing?.name ?? "",
    },
    async onSubmit(submitted) {
      if (await persist(submitted)) {
        pop();
      }
    },
    validation: {
      feeds: FormValidation.Required,
      name: FormValidation.Required,
    },
  });

  function persist(next: typeof values) {
    // Each save finds the list by the name the one before it stored.
    lastSave.current = lastSave.current.then(() => write(next));
    return lastSave.current;
  }

  async function write({ name, feeds: ids }: typeof values) {
    try {
      const feeds = selectFeeds(options, ids);
      await save((lists) => saveList(lists, name, feeds, savedName.current));
      savedName.current = name.trim();
      setValidationError("name", undefined);
      setValidationError("feeds", undefined);
      return true;
    } catch (failure) {
      if (failure instanceof z.ZodError) {
        const [issue] = failure.issues;
        setValidationError(
          issue?.path[1] === "feeds" ? "feeds" : "name",
          issue?.message,
        );
      } else {
        await showFailureToast(failure, { title: "Couldn’t save watchlist" });
      }
      return false;
    }
  }

  async function autosave(next: typeof values) {
    // A new list isn't invalid yet while its first fields are being filled in.
    if (savedName.current || (next.name.trim() && next.feeds.length > 0)) {
      await persist(next);
    }
  }

  return (
    <Form
      actions={
        <ActionPanel>
          {options.length > 0 && (
            <Action.SubmitForm
              icon={Icon.Check}
              onSubmit={handleSubmit}
              title="Done"
            />
          )}
          <Action
            icon={Icon.ArrowClockwise}
            onAction={revalidate}
            shortcut={Keyboard.Shortcut.Common.Refresh}
            title="Reload Feeds"
          />
          <EditApiKey />
        </ActionPanel>
      }
      isLoading={isLoading}
      navigationTitle={editing ? "Edit Watchlist" : "New Watchlist"}
    >
      <Form.TextField
        {...itemProps.name}
        onChange={async (name) => {
          itemProps.name.onChange?.(name);
          await autosave({ ...values, name });
        }}
        placeholder="e.g. Currencies"
        title="Name"
      />
      {error ? <Form.Description text={error.message} /> : undefined}
      {feeds?.length === 0 && (
        <Form.Description text="This key has no accessible price feeds. Check your Pyth Pro API key." />
      )}
      {options.length > 0 && (
        <Form.TagPicker
          {...itemProps.feeds}
          info={`Changes save automatically. Select up to ${MAX_FEEDS} feeds. The first ones appear on narrow cards.`}
          onChange={async (ids) => {
            itemProps.feeds.onChange?.(ids);
            await autosave({ ...values, feeds: ids });
          }}
          placeholder="Search symbols"
          title="Price Feeds"
        >
          {options.map((feed) => (
            <Form.TagPicker.Item
              key={feed.pyth_lazer_id}
              title={feed.symbol}
              value={String(feed.pyth_lazer_id)}
            />
          ))}
        </Form.TagPicker>
      )}
    </Form>
  );
}
