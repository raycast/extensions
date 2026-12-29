import { Action, ActionPanel, Clipboard, Form, Icon, open, showToast, Toast } from "@raycast/api";
import { useRef } from "react";
import { FormValidation, useForm } from "@raycast/utils";

import { type CreateListingResponse, request, SubmissionKey, webUrl } from "./lib/api";
import { reportError, tokenSettingsUrl } from "./lib/errors";
import { parseAmountCents } from "./lib/format";
import { useConnectedMarketplaces, usePlatformNames } from "./lib/hooks";

/** Crossly's master condition enum (POST /v1/listings `condition`), mapped to each marketplace's own value. */
const CONDITIONS = [
  { value: "new", title: "New" },
  { value: "like_new", title: "Like New" },
  { value: "good", title: "Good" },
  { value: "fair", title: "Fair" },
  { value: "poor", title: "Poor" },
  { value: "refurbished", title: "Refurbished" },
];

interface Values {
  title: string;
  price: string;
  description: string;
  condition: string;
  brand: string;
  size: string;
  quantity: string;
  sku: string;
  photos: string;
  platforms: string[];
  createInventoryItem: boolean;
}

/** The typed price in dollars, or null when it isn't a valid amount (see parseAmountCents). */
function parsePrice(value: string | undefined): number | null {
  const cents = parseAmountCents(value);
  return cents === null ? null : cents / 100;
}

function photoUrls(value: string): string[] {
  return value
    .split(/[\s,]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

export default function CreateListing() {
  const platformName = usePlatformNames();
  const marketplaces = useConnectedMarketplaces();
  // One key per listing: retrying the unchanged form reuses it, so a lost response can't create a duplicate.
  const submission = useRef(new SubmissionKey()).current;

  const { handleSubmit, itemProps, reset, focus } = useForm<Values>({
    initialValues: { condition: "good", quantity: "1", createInventoryItem: true, platforms: [] },
    async onSubmit(values) {
      const price = parsePrice(values.price) as number;
      const quantity = Math.max(1, parseInt(values.quantity || "1", 10) || 1);
      const data: Record<string, unknown> = {
        title: values.title.trim(),
        price,
        quantity,
      };
      if (values.description.trim()) data.description = values.description.trim();
      if (values.size.trim()) data.size = values.size.trim();
      if (values.sku.trim()) data.sku = values.sku.trim();
      const images = photoUrls(values.photos);
      if (images.length) data.images = images;

      const toast = await showToast({ style: Toast.Style.Animated, title: "Creating listing…" });
      try {
        const res = await request<CreateListingResponse>("POST", "/listings", {
          body: {
            platforms: values.platforms,
            data,
            condition: values.condition || undefined,
            brand: values.brand.trim() || undefined,
            createInventoryItem: values.createInventoryItem,
          },
          submission,
        });
        const url = `${webUrl()}/listings/${res.listing.id}/edit`;
        const posted = res.jobs.map((j) => platformName(j.platform));
        const skipped = res.skipped.map((s) => `${platformName(s.platform)}: ${s.reason}`);
        toast.style = skipped.length && !posted.length ? Toast.Style.Failure : Toast.Style.Success;
        toast.title = posted.length ? "Listing created" : "Saved as draft";
        toast.message = [
          posted.length ? `Posting to ${posted.join(", ")}.` : "",
          skipped.length ? `Skipped ${skipped.join("; ")}` : "",
        ]
          .filter(Boolean)
          .join(" ");
        toast.primaryAction = { title: "Open in Crossly", onAction: () => open(url) };
        toast.secondaryAction = { title: "Copy Link", onAction: () => Clipboard.copy(url) };
        reset({ condition: "good", quantity: "1", createInventoryItem: true, platforms: values.platforms });
        focus("title");
      } catch (error) {
        toast.hide();
        await reportError(error, "Couldn't create listing");
      }
    },
    validation: {
      title: FormValidation.Required,
      price: (value) => (parsePrice(value) === null ? "Enter a price, e.g. 24.99" : undefined),
      quantity: (value) => (value && !/^\d+$/.test(value.trim()) ? "Whole number" : undefined),
      photos: (value) =>
        value && photoUrls(value).some((u) => !/^https:\/\//i.test(u)) ? "One https:// image URL per line" : undefined,
      platforms: (value) => (!value || value.length === 0 ? "Pick at least one marketplace" : undefined),
    },
  });

  const options = marketplaces.data ?? [];

  return (
    <Form
      isLoading={marketplaces.isLoading}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Create and Crosspost" icon={Icon.Upload} onSubmit={handleSubmit} />
          <Action.OpenInBrowser title="Open Full Listing Editor" url={`${webUrl()}/listings/new`} />
          <Action.OpenInBrowser title="Manage Tokens on Crossly" url={tokenSettingsUrl()} />
        </ActionPanel>
      }
    >
      <Form.TextField title="Title" placeholder="Nike Air Max 90 White Grey, Size 10" {...itemProps.title} />
      <Form.TextField title="Price" placeholder="49.99" {...itemProps.price} />
      <Form.TextArea
        title="Description"
        placeholder="Condition notes, measurements, flaws…"
        {...itemProps.description}
      />
      <Form.Dropdown title="Condition" {...itemProps.condition}>
        {CONDITIONS.map((c) => (
          <Form.Dropdown.Item key={c.value} value={c.value} title={c.title} />
        ))}
      </Form.Dropdown>
      <Form.TextField title="Brand" placeholder="Nike" {...itemProps.brand} />
      <Form.TextField title="Size" placeholder="10" {...itemProps.size} />
      <Form.TextField title="Quantity" placeholder="1" {...itemProps.quantity} />
      <Form.TextField title="SKU" placeholder="Optional; your SKU preset fills it if blank" {...itemProps.sku} />
      <Form.TextArea
        title="Photo URLs"
        placeholder="https://… one image URL per line"
        info="Public https image links. Crossly copies them to its own CDN. To upload photos from your computer, use the full listing editor."
        {...itemProps.photos}
      />
      <Form.Separator />
      <Form.TagPicker title="Marketplaces" placeholder="Where to post it" {...itemProps.platforms}>
        {options.map((m) => (
          <Form.TagPicker.Item
            key={m.id}
            value={m.id}
            title={m.detail ? `${platformName(m.id)} (${m.detail})` : platformName(m.id)}
          />
        ))}
      </Form.TagPicker>
      {!marketplaces.isLoading && options.length === 0 ? (
        <Form.Description
          text={
            marketplaces.error
              ? `Couldn't load your marketplaces: ${marketplaces.error.message}`
              : "No marketplaces connected yet. Connect one under Settings → Platforms on Crossly."
          }
        />
      ) : null}
      <Form.Checkbox
        label="Track it in inventory"
        info="Creates the inventory item behind this listing so a sale decrements stock and counts its cost."
        {...itemProps.createInventoryItem}
      />
    </Form>
  );
}
