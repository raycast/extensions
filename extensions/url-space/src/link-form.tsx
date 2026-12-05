import {
  Action,
  ActionPanel,
  Clipboard,
  Form,
  getPreferenceValues,
  Icon,
  popToRoot,
  useNavigation,
  showHUD,
  showToast,
  Toast,
} from "@raycast/api";
import { useCachedPromise, useForm } from "@raycast/utils";
import { useEffect, useRef, useState } from "react";
import {
  createCollection,
  createLink,
  fetchMetadata,
  Link,
  LinkInput,
  listCollections,
  LinkMetadata,
  listTags,
  NamedItem,
  showApiErrorToast,
  updateLink,
} from "./api";
import { getActiveTab, getTabMetadata, isHttpUrl } from "./page-metadata";

const NO_COLLECTION = "none";
const NEW_COLLECTION = "new";
const MAX_TAGS_PER_LINK = 10;

type Values = {
  url: string;
  title: string;
  description: string;
  collection: string;
  newCollectionName: string;
  tags: string[];
  favourite: boolean;
  forLater: boolean;
};

// Adds a new link, or edits `link` when given.
export function LinkForm({
  link,
  onSaved,
}: {
  link?: Link;
  onSaved?: () => void;
}) {
  const { favouriteByDefault, forLaterByDefault } =
    getPreferenceValues<Preferences>();
  const { pop } = useNavigation();
  const onError = (error: Error) =>
    showApiErrorToast(error, "Could not load tags and collections");
  const tags = useCachedPromise(listTags, [], { onError });
  const collections = useCachedPromise(listCollections, [], { onError });
  const [isFetchingMetadata, setIsFetchingMetadata] = useState(false);
  // Starts at the saved URL, so editing a link only fetches a new one.
  const lastMetadataUrl = useRef<string>(link?.url);
  // Reused on retry so a failed link save doesn't create the collection twice.
  const createdCollection = useRef<NamedItem>(undefined);

  const { handleSubmit, itemProps, values, setValue, setValidationError } =
    useForm<Values>({
      initialValues: {
        url: link?.url ?? "",
        title: link?.title ?? "",
        description: link?.description ?? "",
        collection: link?.collection?.id ?? NO_COLLECTION,
        newCollectionName: "",
        tags: link?.tags.map((tag) => tag.name) ?? [],
        favourite: link?.favourite ?? favouriteByDefault,
        forLater: link?.forLater ?? forLaterByDefault,
      },
      validation: {
        url: (value) =>
          isHttpUrl(value?.trim() ?? "") ? undefined : "Enter a valid URL",
        title: (value) => {
          const length = [...(value?.trim() ?? "")].length;
          return length < 3 || length > 255
            ? "Title must be between 3 and 255 characters"
            : undefined;
        },
        description: (value) =>
          [...(value?.trim() ?? "")].length > 512
            ? "Description must be at most 512 characters"
            : undefined,
        tags: (value) =>
          (value?.length ?? 0) > MAX_TAGS_PER_LINK
            ? `A link can have at most ${MAX_TAGS_PER_LINK} tags`
            : undefined,
      },
      async onSubmit(values) {
        const newCollectionName = values.newCollectionName?.trim() ?? "";
        const isNewCollection = values.collection === NEW_COLLECTION;
        if (
          isNewCollection &&
          (newCollectionName.length < 2 || newCollectionName.length > 128)
        ) {
          setValidationError(
            "newCollectionName",
            "Name must be between 2 and 128 characters",
          );
          return;
        }

        const toast = await showToast({
          style: Toast.Style.Animated,
          title: link ? "Saving link" : "Adding link",
        });

        try {
          let collectionId: string | undefined;
          if (isNewCollection) {
            if (createdCollection.current?.name !== newCollectionName) {
              createdCollection.current =
                await createCollection(newCollectionName);
            }
            collectionId = createdCollection.current.id;
          } else if (values.collection !== NO_COLLECTION) {
            collectionId = values.collection;
          }

          const input: LinkInput = {
            url: values.url.trim(),
            title: values.title.trim(),
            description: values.description.trim(),
            collectionId,
            tags: values.tags,
            favourite: values.favourite,
            forLater: values.forLater,
          };

          if (link) {
            await updateLink(link.id, input);
            toast.style = Toast.Style.Success;
            toast.title = "Link saved";
            onSaved?.();
            pop();
          } else {
            await createLink(input);
            await toast.hide();
            await showHUD("Link added to url.space");
            await popToRoot({ clearSearchBar: true });
          }
        } catch (error) {
          await toast.hide();
          await showApiErrorToast(
            error,
            link ? "Could not save link" : "Could not add link",
          );
        }
      },
    });

  const valuesRef = useRef(values);
  valuesRef.current = values;

  // Fills only the fields that are still empty, so typed text is kept.
  function fillEmptyFields(url: string, metadata: LinkMetadata) {
    if (valuesRef.current.url.trim() !== url) return;
    if (!valuesRef.current.title.trim() && metadata.title) {
      setValue("title", metadata.title);
      setValidationError("title", undefined);
    }
    if (!valuesRef.current.description.trim() && metadata.description) {
      setValue("description", metadata.description);
      setValidationError("description", undefined);
    }
  }

  async function loadMetadata(url: string) {
    const { title, description } = valuesRef.current;
    if (
      !isHttpUrl(url) ||
      url === lastMetadataUrl.current ||
      (title.trim() && description.trim())
    ) {
      return;
    }
    lastMetadataUrl.current = url;
    setIsFetchingMetadata(true);
    try {
      fillEmptyFields(url, await fetchMetadata(url));
    } catch {
      // Metadata is a convenience; the fields stay editable by hand.
      lastMetadataUrl.current = undefined;
    } finally {
      setIsFetchingMetadata(false);
    }
  }

  useEffect(() => {
    if (link) return;
    (async () => {
      const tab = await getActiveTab();
      const url = tab?.url ?? (await getClipboardUrl());
      if (!url || valuesRef.current.url) return;
      setValue("url", url);
      valuesRef.current = { ...valuesRef.current, url };
      if (tab) {
        setIsFetchingMetadata(true);
        const metadata = await getTabMetadata(tab);
        setIsFetchingMetadata(false);
        fillEmptyFields(url, metadata);
        valuesRef.current = {
          ...valuesRef.current,
          title: valuesRef.current.title || metadata.title,
          description: valuesRef.current.description || metadata.description,
        };
      }
      await loadMetadata(url);
    })();
  }, []);

  return (
    <Form
      isLoading={isFetchingMetadata || tags.isLoading || collections.isLoading}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title={link ? "Save Link" : "Add Link"}
            icon={link ? Icon.Check : Icon.Plus}
            onSubmit={handleSubmit}
          />
        </ActionPanel>
      }
    >
      <Form.TextField
        title="URL"
        placeholder="https://alistapart.com/article/responsive-web-design/"
        {...itemProps.url}
        onBlur={(event) => {
          itemProps.url.onBlur?.(event);
          loadMetadata(event.target.value?.trim() ?? "");
        }}
      />
      <Form.TextField
        title="Title"
        placeholder={
          isFetchingMetadata ? "Fetching title…" : "Responsive Web Design"
        }
        {...itemProps.title}
      />
      <Form.TextArea
        title="Description"
        placeholder={isFetchingMetadata ? "Fetching description…" : undefined}
        {...itemProps.description}
      />
      <Form.Separator />
      <Form.Dropdown title="Collection" {...itemProps.collection}>
        <Form.Dropdown.Item value={NO_COLLECTION} title="No Collection" />
        <Form.Dropdown.Section>
          {collections.data?.map((collection) => (
            <Form.Dropdown.Item
              key={collection.id}
              value={collection.id}
              title={collection.name}
              icon={Icon.Folder}
            />
          ))}
        </Form.Dropdown.Section>
        <Form.Dropdown.Item
          value={NEW_COLLECTION}
          title="New Collection…"
          icon={Icon.Plus}
        />
      </Form.Dropdown>
      {values.collection === NEW_COLLECTION && (
        <Form.TextField
          title="Collection Name"
          placeholder="Keto recipes"
          {...itemProps.newCollectionName}
        />
      )}
      <Form.TagPicker title="Tags" {...itemProps.tags}>
        {tags.data?.map((tag) => (
          <Form.TagPicker.Item
            key={tag.id}
            value={tag.name}
            title={tag.name}
            icon={Icon.Tag}
          />
        ))}
      </Form.TagPicker>
      <Form.Separator />
      <Form.Checkbox label="Favorite" {...itemProps.favourite} />
      <Form.Checkbox label="For Later" {...itemProps.forLater} />
    </Form>
  );
}

async function getClipboardUrl() {
  const text = (await Clipboard.readText())?.trim();
  return text && isHttpUrl(text) ? text : undefined;
}
