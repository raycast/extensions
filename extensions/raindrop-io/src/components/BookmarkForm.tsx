import { Action, ActionPanel, Form, getPreferenceValues, Icon } from "@raycast/api";
import { FormValidation, useCachedState, useForm } from "@raycast/utils";
import { useEffect, useMemo, useRef, useState } from "react";
import { CollectionItem, FormValues } from "../types";

import { bookmarkDestination, savedDestination } from "../helpers/bookmarkDestination";
import { buildCollectionsOptions } from "../helpers/collections";
import { useCollections } from "../hooks/useCollections";
import { useTags } from "../hooks/useTags";
import { createCollection, createBookmark, getLinkTitle } from "../helpers/utils";

async function updateBookmark({
  preferences,
  values,
  bookmarkId,
  showCollectionCreation,
}: {
  preferences: Preferences;
  values: FormValues;
  bookmarkId: number;
  showCollectionCreation: boolean;
}) {
  let collectionId = values.collection;

  if (showCollectionCreation && values.newCollection) {
    collectionId = await createCollection({
      preferences,
      title: values.newCollection,
    }).then((data) => data.item._id.toString());
  }

  return fetch(`https://api.raindrop.io/rest/v1/raindrop/${bookmarkId}`, {
    method: "PUT",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${preferences.token}`,
    },
    body: JSON.stringify({
      link: values.link.trim(),
      title: values.title,
      note: values.note,
      collectionId,
      tags: values.tags,
      pleaseParse: {},
    }),
  });
}

type BookmarkFormProps = {
  isLoading?: boolean;
  defaultLink?: string;
  onWillSave?: () => void;
  onSaved?: () => void;
  onError?: (error: Error) => void;
  mode?: "create" | "edit";
  bookmarkId?: number;
  defaultValues?: Partial<FormValues>;
};

export const BookmarkForm = (props: BookmarkFormProps) => {
  const mode = props.bookmarkId ? "edit" : "create";
  const preferences = getPreferenceValues<Preferences>();
  const {
    data: collectionsData,
    isLoading: isLoadingCollections,
    error: collectionsError,
    revalidate,
  } = useCollections();
  const { data: tags } = useTags();
  const [lastDestination, setLastDestination] = useCachedState("last-added-collection", "-1", {
    cacheNamespace: "bookmark-form",
  });
  const [selection, setSelection] = useState<string>();
  const [createdCollection, setCreatedCollection] = useState<CollectionItem>();
  const showCollectionCreation = selection === "-2";
  const linkRef = useRef<string>(props.defaultValues?.link ?? "");
  const collections = useMemo(() => {
    const options = collectionsData?.result ? buildCollectionsOptions(collectionsData) : [];
    // An inline save can finish before the refreshed collection list includes its destination.
    if (createdCollection && !options.some(({ value }) => value === createdCollection.value)) {
      return [...options, createdCollection];
    }
    return options;
  }, [collectionsData, createdCollection]);
  const remember = mode === "create" && preferences.useLastCollection;
  const dropdownValue =
    selection ??
    bookmarkDestination(collections, remember ? lastDestination : undefined, props.defaultValues?.collection);
  const waitingForDestination =
    remember &&
    !selection &&
    !props.defaultValues?.collection &&
    Number(lastDestination) > 0 &&
    dropdownValue === "-1" &&
    isLoadingCollections;
  const { handleSubmit, itemProps, setValue, reset, focus } = useForm<FormValues>({
    async onSubmit(values) {
      props.onWillSave?.();
      values = { ...values, collection: dropdownValue };

      try {
        const response =
          mode === "edit" && props.bookmarkId
            ? await updateBookmark({
                preferences,
                values,
                bookmarkId: props.bookmarkId,
                showCollectionCreation,
              })
            : await createBookmark({
                preferences,
                values,
                showCollectionCreation,
              });

        if (mode === "create") {
          const destination = await savedDestination(response, dropdownValue);
          if (remember && destination) setLastDestination(destination);
          if (showCollectionCreation) {
            if (destination && Number(destination) > 0 && values.newCollection) {
              setCreatedCollection({ value: Number(destination), label: values.newCollection });
            }
            void revalidate();
          }
          setSelection(undefined);
          reset({ link: "", collection: remember ? destination : "-1", tags: [] });
          focus("link");
        } else if (!response.ok) {
          throw new Error(response.statusText);
        }
        props.onSaved?.();
      } catch (error) {
        if (error instanceof Error) {
          props.onError?.(error);
        }
      }
    },
    validation: {
      link: FormValidation.Required,
      collection: () => (waitingForDestination ? "Please wait for your saved collection to load" : undefined),
      newCollection: (value) => {
        if (showCollectionCreation && value === "") {
          return "This field is required";
        }
      },
    },
    initialValues: {
      link: props.defaultLink ?? "",
      title: undefined,
      collection: dropdownValue,
      ...props.defaultValues,
    },
  });

  useEffect(() => {
    if (props.defaultLink) {
      setValue("link", props.defaultLink);
    }
  }, [props.defaultLink, setValue]);

  const defaultTitle = props.defaultValues?.title;

  useEffect(() => {
    if (!props.defaultLink) {
      return;
    }
    // Remember the link so blurring the unchanged link field doesn't refetch and overwrite the title
    linkRef.current = props.defaultLink;
    if (defaultTitle) {
      setValue("title", defaultTitle);
      return;
    }
    getLinkTitle(props.defaultLink).then((title) => {
      setValue("title", title);
    });
  }, [props.defaultLink, defaultTitle]);

  return (
    <Form
      isLoading={props.isLoading || waitingForDestination}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title={mode === "edit" ? "Update Bookmark" : "Add Bookmark"}
            icon={mode === "edit" ? Icon.Pencil : Icon.PlusCircle}
            onSubmit={handleSubmit}
          />
        </ActionPanel>
      }
    >
      <Form.TextField
        {...itemProps.link}
        title="Link"
        placeholder="https://example.com"
        info={mode === "edit" ? undefined : "You can add multiple links separated by commas, spaces, or semicolons."}
        autoFocus
        onBlur={(event) => {
          const link = event.target.value;
          if (link && link !== linkRef.current) {
            // Fetch title if the link has changed
            linkRef.current = link;
            getLinkTitle(link).then((title) => {
              setValue("title", title);
            });
          }
        }}
      />
      <Form.TextField {...itemProps.title} title="Title" placeholder="Example title" />
      <Form.TextArea {...itemProps.note} title="Note" placeholder="Add a note" />
      <Form.Dropdown
        {...itemProps.collection}
        title="Collection"
        isLoading={isLoadingCollections}
        value={dropdownValue}
        onChange={setSelection}
      >
        <Form.Dropdown.Item key="-2" value="-2" title="Create Collection" icon={Icon.Plus} />
        <Form.Dropdown.Item key="-1" value="-1" title="Unsorted" icon={Icon.Tray} />
        <Form.Dropdown.Section title="Collections">
          {collectionsError && !collections.length ? (
            <Form.Dropdown.Item
              key="collections-error"
              value="-1"
              title="Unable to load collections"
              icon={Icon.ExclamationMark}
            />
          ) : (
            collections.map(({ value, label, name, cover }) => (
              <Form.Dropdown.Item
                key={value}
                value={`${value ?? "-1"}`}
                title={name && name !== label ? `${name} (${label})` : label}
                icon={cover ? { source: cover } : { source: Icon.Folder }}
              />
            ))
          )}
        </Form.Dropdown.Section>
      </Form.Dropdown>
      {showCollectionCreation && (
        <Form.TextField {...itemProps.newCollection} title="New Collection" placeholder="Name" />
      )}
      <Form.TagPicker {...itemProps.tags} title="Tags">
        {tags?.items?.map(({ _id }) => (
          <Form.TagPicker.Item key={_id} value={_id} title={_id} />
        ))}
      </Form.TagPicker>
    </Form>
  );
};
