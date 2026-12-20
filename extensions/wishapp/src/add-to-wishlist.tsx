import { Action, ActionPanel, Form, Icon, PopToRootType, Toast, showHUD, showToast, useNavigation } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { useEffect, useRef, useState } from "react";
import { InvalidApiKeyView } from "./components/invalid-api-key";
import { NoWishlistsView } from "./components/no-wishlists";
import { WishPreview } from "./components/wish-preview";
import { UnauthorizedError, apiFetch, useWishlists } from "./lib/api";
import { CURRENCIES } from "./lib/currencies";
import { productImageUrl } from "./lib/image";
import { FETCH_DETAILS, PREVIEW_WISH, PREVIEW_WISH_HINT, SUBMIT_FORM, SUBMIT_HINT } from "./lib/shortcuts";
import type { CreateItemInput, ProductInfoResponse, Wishlist } from "./lib/types";
import { ALLOWED_IMAGE_EXTENSIONS, isAllowedImagePath, uploadItemImage } from "./lib/upload";

type FormState = {
  wishlistId: string;
  categoryId: string; // "" is None
  url: string;
  title: string;
  description: string;
  image: string;
  imageFile: string[];
  currency: string;
  price: string;
  quantity: string;
  priorityWish: boolean;
};

const EMPTY_FORM: FormState = {
  wishlistId: "",
  categoryId: "",
  url: "",
  title: "",
  description: "",
  image: "",
  imageFile: [],
  currency: "",
  price: "",
  quantity: "1",
  priorityWish: false,
};

/**
 * The scraper rejects anything but https, and checks it with a literal
 * `startsWith("https://")` (lib/server/product-info/fetch.ts: fetchProductSchema),
 * so catch it here rather than round-tripping a 422 into a generic toast.
 * Mirrors `validateUrl` in components/wishlists/items/wishlist-item-form.tsx.
 *
 * Returns the parsed href, not the raw input: `HTTPS://X.COM` and `https:/x.com`
 * both parse as https yet fail the server's literal prefix check, so only the
 * normalized form is ever sent.
 */
const httpsUrl = (value: string): string | undefined => {
  try {
    const url = new URL(value.trim());
    return url.protocol === "https:" ? url.href : undefined;
  } catch {
    return undefined;
  }
};

export default function Command() {
  const [unauthorized, setUnauthorized] = useState(false);

  if (unauthorized) return <InvalidApiKeyView />;

  return <AddForm onUnauthorized={() => setUnauthorized(true)} />;
}

function AddForm({ onUnauthorized }: { onUnauthorized: () => void }) {
  const { sections, wishlists, isLoading, revalidate } = useWishlists(onUnauthorized);
  const { push, pop } = useNavigation();
  const [values, setValues] = useState<FormState>(EMPTY_FORM);
  const [submitting, setSubmitting] = useState(false);
  const [fetchingDetails, setFetchingDetails] = useState(false);
  const busy = useRef(false);
  const previewOpen = useRef(false);
  const latest = useRef({ values, wishlists });
  useEffect(() => {
    latest.current = { values, wishlists };
  }, [values, wishlists]);

  // Seed the first wishlist as the default once data arrives.
  const first = wishlists[0];
  useEffect(() => {
    if (!first || values.wishlistId) return;
    setValues((previous) => ({
      ...previous,
      wishlistId: first.id,
      currency: previous.currency || first.defaultCurrency,
    }));
  }, [first, values.wishlistId]);

  const selectWishlist = (wishlistId: string) => {
    const wishlist = wishlists.find((candidate) => candidate.id === wishlistId);
    setValues((previous) => ({
      ...previous,
      wishlistId,
      // Categories belong to one wishlist, so the choice doesn't carry over.
      categoryId: "",
      currency: wishlist ? wishlist.defaultCurrency : previous.currency,
    }));
  };

  const fetchProductDetails = async () => {
    const url = httpsUrl(values.url);
    if (!url) {
      await showToast({ style: Toast.Style.Failure, title: "Enter a valid https:// URL first" });
      return;
    }

    if (busy.current) return;
    busy.current = true;
    setFetchingDetails(true);
    const toast = await showToast({ style: Toast.Style.Animated, title: "Fetching product details…" });
    try {
      const { data: product } = await apiFetch<ProductInfoResponse>("/api/v1/product-info", {
        method: "POST",
        body: JSON.stringify({ url }),
      });
      await toast.hide();
      const current = latest.current.values;
      if (httpsUrl(current.url) !== url) return;
      const { title, price, currency, image } = product;
      if (!title && price == null && !currency && !image) {
        await showToast({ style: Toast.Style.Failure, title: "Couldn't read anything from that page" });
        return;
      }

      const draft = {
        ...current,
        ...(title && current.title === values.title && { title }),
        ...(price != null && current.price === values.price && { price: String(price) }),
        ...(currency && current.currency === values.currency && { currency }),
        ...(image && current.image === values.image && { image }),
      };
      setValues(draft);
      previewWish(draft);
    } catch (error) {
      await toast.hide();
      if (error instanceof UnauthorizedError) onUnauthorized();
      else showFailureToast(error, { title: "Could not fetch details" });
    } finally {
      busy.current = false;
      setFetchingDetails(false);
    }
  };

  const previewWish = (draft: FormState) => {
    const wishlist = latest.current.wishlists.find((candidate) => candidate.id === draft.wishlistId);
    if (!wishlist || previewOpen.current) return;
    previewOpen.current = true;
    const item = buildItem(draft, wishlist);
    push(
      <WishPreview
        wishlist={wishlist}
        item={item}
        localFile={draft.imageFile[0]}
        error={validate(item)}
        onAdd={() => addItem(wishlist, item, draft.imageFile[0])}
      />,
      () => {
        previewOpen.current = false;
      },
    );
  };

  const addItem = async (wishlist: Wishlist, item: CreateItemInput, localFile?: string) => {
    const invalid = validate(item);
    if (invalid) {
      await showToast({ style: Toast.Style.Failure, title: invalid });
      return;
    }
    if (busy.current) return;
    busy.current = true;
    setSubmitting(true);

    const toast = await showToast({
      style: Toast.Style.Animated,
      title: localFile ? "Uploading image…" : "Adding to wishlist…",
    });
    let uploaded = !localFile;

    try {
      const imageKey = localFile ? await uploadItemImage(localFile) : undefined;
      uploaded = true;
      toast.title = "Adding to wishlist…";

      await apiFetch(`/api/v1/wishlists/${wishlist.id}/items`, {
        method: "POST",
        body: JSON.stringify({ ...item, imageKey }),
      });

      // Tear down the animated toast, then close with an immediate pop-to-root.
      // Raycast keeps commands warm by default (the user's "Pop to Root Search"
      // preference), which would restore this filled-in form on reopen. Forcing
      // Immediate exits to Raycast's root search so the next launch starts fresh.
      await toast.hide();
      await showHUD("Added to WishApp ✓", { clearRootSearch: true, popToRootType: PopToRootType.Immediate });
    } catch (error) {
      await toast.hide();
      if (error instanceof UnauthorizedError) {
        if (previewOpen.current) pop();
        onUnauthorized();
        return;
      }
      showFailureToast(error, { title: uploaded ? "Could not add item" : "Could not upload image" });
    } finally {
      busy.current = false;
      setSubmitting(false);
    }
  };

  const wishlist = wishlists.find((candidate) => candidate.id === values.wishlistId);
  const categories = wishlist?.categories ?? [];
  const hasUrl = httpsUrl(values.url) !== undefined;
  const titleEmpty = values.title.trim().length === 0;
  // When the user pasted a URL but hasn't set a title, promote "Fetch Details"
  // into the primary submit slot so it reads as the expected next step.
  const fetchIsPrimary = hasUrl && titleEmpty;

  const fetchAction = (
    <Action.SubmitForm
      title="Fetch Details from URL"
      icon={Icon.Download}
      shortcut={fetchIsPrimary ? undefined : FETCH_DETAILS}
      onSubmit={fetchProductDetails}
    />
  );
  const submitAction = (
    <Action.SubmitForm
      title="Add to Wishlist"
      icon={Icon.Plus}
      shortcut={fetchIsPrimary ? SUBMIT_FORM : undefined}
      onSubmit={async () => {
        if (!wishlist) {
          await showToast({ style: Toast.Style.Failure, title: "Pick a wishlist" });
          return;
        }
        return addItem(wishlist, buildItem(values, wishlist), values.imageFile[0]);
      }}
    />
  );

  // No wishlists to add to yet: prompt to create one on the web instead of
  // dead-ending in an unusable form.
  if (!isLoading && wishlists.length === 0) return <NoWishlistsView onRefresh={revalidate} />;

  return (
    <Form
      isLoading={isLoading || submitting || fetchingDetails}
      actions={
        <ActionPanel>
          {fetchIsPrimary ? fetchAction : submitAction}
          {fetchIsPrimary ? submitAction : hasUrl && fetchAction}
          {wishlist && !fetchingDetails && !submitting && (
            <Action title="Preview Wish" icon={Icon.Eye} shortcut={PREVIEW_WISH} onAction={() => previewWish(values)} />
          )}
        </ActionPanel>
      }
    >
      <Form.Dropdown id="wishlistId" title="Wishlist" value={values.wishlistId} onChange={selectWishlist}>
        {sections
          .filter(([, sectionWishlists]) => sectionWishlists.length > 0)
          .map(([title, sectionWishlists]) => (
            <Form.Dropdown.Section key={title} title={title}>
              {sectionWishlists.map((wishlist) => (
                <Form.Dropdown.Item key={wishlist.id} value={wishlist.id} title={wishlist.title} />
              ))}
            </Form.Dropdown.Section>
          ))}
      </Form.Dropdown>
      {categories.length > 0 && (
        <Form.Dropdown
          id="categoryId"
          title="Category"
          value={values.categoryId}
          onChange={(categoryId) => setValues((previous) => ({ ...previous, categoryId }))}
        >
          <Form.Dropdown.Item value="" title="None" />
          {categories.map((category) => (
            <Form.Dropdown.Item
              key={category.id}
              value={category.id}
              title={category.name}
              icon={category.icon ?? undefined}
            />
          ))}
        </Form.Dropdown>
      )}
      <Form.TextField
        id="url"
        title="URL"
        placeholder="Paste a product URL"
        info={fetchIsPrimary ? `Press ${SUBMIT_HINT} to fetch product details` : undefined}
        value={values.url}
        onChange={(url) => setValues((previous) => ({ ...previous, url }))}
      />
      <Form.Separator />
      <Form.TextField
        id="title"
        title="Title"
        placeholder={fetchingDetails ? "Fetching…" : "What is it?"}
        value={values.title}
        onChange={(title) => setValues((previous) => ({ ...previous, title }))}
      />
      <Form.TextArea
        id="description"
        title="Description"
        placeholder="Notes, size, color, specific variant…"
        value={values.description}
        onChange={(description) => setValues((previous) => ({ ...previous, description }))}
      />
      <Form.TextField
        id="image"
        title="Image URL"
        placeholder="https://…"
        info={`Press ${PREVIEW_WISH_HINT} to preview this wish`}
        value={values.image}
        onChange={(image) => setValues((previous) => ({ ...previous, image }))}
      />
      <Form.FilePicker
        id="imageFile"
        title="Upload Image"
        info={`Supported: ${ALLOWED_IMAGE_EXTENSIONS.join(", ")}. Max 5 MB. Overrides the URL above when set.`}
        allowMultipleSelection={false}
        canChooseDirectories={false}
        value={values.imageFile}
        onChange={(imageFile) => {
          // Raycast's FilePicker has no MIME filter, so reject non-image
          // selections as the user picks one rather than letting submit fail.
          const picked = imageFile[0];
          if (picked && !isAllowedImagePath(picked)) {
            showToast({
              style: Toast.Style.Failure,
              title: "Unsupported file type",
              message: `Use ${ALLOWED_IMAGE_EXTENSIONS.join(", ")}`,
            });
            setValues((previous) => ({ ...previous, imageFile: [] }));
            return;
          }
          setValues((previous) => ({ ...previous, imageFile }));
        }}
      />
      <Form.Separator />
      {/* Only render once a currency is seeded. A Raycast dropdown always forces
          a selection, so mounting it with an empty value would auto-pick the
          first item and clobber the wishlist's default currency. */}
      {values.currency ? (
        <Form.Dropdown
          id="currency"
          title="Currency"
          info="Defaults to the wishlist's currency."
          value={values.currency}
          onChange={(currency) => setValues((previous) => ({ ...previous, currency }))}
        >
          {CURRENCIES.map((currency) => (
            <Form.Dropdown.Item
              key={currency.code}
              value={currency.code}
              title={`${currency.code} · ${currency.name}`}
            />
          ))}
        </Form.Dropdown>
      ) : null}
      <Form.TextField
        id="price"
        title="Price"
        placeholder="Optional"
        value={values.price}
        onChange={(price) => setValues((previous) => ({ ...previous, price }))}
      />
      <Form.TextField
        id="quantity"
        title="Quantity"
        placeholder="1"
        value={values.quantity}
        onChange={(quantity) => setValues((previous) => ({ ...previous, quantity }))}
      />
      <Form.Checkbox
        id="priorityWish"
        label="Priority Wish"
        value={values.priorityWish}
        onChange={(priorityWish) => setValues((previous) => ({ ...previous, priorityWish }))}
      />
    </Form>
  );
}

function validate({ title, image, price, quantity }: CreateItemInput): string | undefined {
  if (!title) return "Title is required";
  if (image && !productImageUrl(image)) return "Enter a valid image URL or clear it";
  if (price !== undefined && (!Number.isFinite(price) || price < 0)) return "Price must be a positive number";
  if (!Number.isInteger(quantity) || quantity < 1) return "Quantity must be a whole number of 1 or more";
  return undefined;
}

function buildItem(values: FormState, wishlist: Wishlist): CreateItemInput {
  const item: CreateItemInput = {
    title: values.title.trim().slice(0, 255),
    currency: (values.currency || wishlist.defaultCurrency).trim(),
    priorityWish: values.priorityWish,
    quantity: values.quantity.trim() ? Number(values.quantity) : 1,
  };
  if (values.description.trim()) item.description = values.description.trim();
  // Store the same canonical href we scraped. An http link is valid to save
  // even though it can't be scraped, so it passes through untouched.
  if (values.url.trim()) item.link = httpsUrl(values.url) ?? values.url.trim();
  if (!values.imageFile.length && values.image.trim()) item.image = values.image.trim();
  if (values.price.trim()) item.price = Number(values.price);
  // Sent only for a category this wishlist still has; never null or "".
  if (wishlist.categories?.some((category) => category.id === values.categoryId)) item.categoryId = values.categoryId;
  return item;
}
