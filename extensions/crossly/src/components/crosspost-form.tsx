import { Action, ActionPanel, Form, Icon, showToast, Toast, useNavigation } from "@raycast/api";
import { useForm } from "@raycast/utils";
import { useRef } from "react";

import { type ListingDetail, request, SubmissionKey } from "../lib/api";
import { reportError } from "../lib/errors";
import { useConnectedMarketplaces, usePlatformNames } from "../lib/hooks";

interface Values {
  platforms: string[];
}

/** Crossposts one listing to more marketplaces: POST /v1/listings/bulk-crosspost. */
export function CrosspostForm({ listing, onDone }: { listing: ListingDetail; onDone: () => void }) {
  const { pop } = useNavigation();
  const platformName = usePlatformNames();
  const marketplaces = useConnectedMarketplaces();
  const liveOn = new Set(listing.platformListings.filter((p) => p.status === "active").map((p) => p.platform));
  const options = (marketplaces.data ?? []).filter((m) => !liveOn.has(m.id));
  const title = listing.title || listing.name || "this listing";
  const submission = useRef(new SubmissionKey()).current;

  const { handleSubmit, itemProps } = useForm<Values>({
    async onSubmit(values) {
      const toast = await showToast({ style: Toast.Style.Animated, title: "Crossposting…" });
      try {
        const res = await request<{ message?: string; bulkJobId: string | null }>("POST", "/listings/bulk-crosspost", {
          body: { listingIds: [listing.id], platforms: values.platforms },
          submission,
        });
        toast.style = Toast.Style.Success;
        toast.title = "Crosspost queued";
        toast.message = res.message ?? values.platforms.map(platformName).join(", ");
        onDone();
        pop();
      } catch (error) {
        toast.hide();
        await reportError(error, "Couldn't crosspost");
      }
    },
    validation: {
      platforms: (value) => (!value || value.length === 0 ? "Pick at least one marketplace" : undefined),
    },
  });

  return (
    <Form
      navigationTitle="Crosspost"
      isLoading={marketplaces.isLoading}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Crosspost" icon={Icon.Upload} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.Description title="Listing" text={title} />
      {liveOn.size > 0 ? <Form.Description title="Live On" text={[...liveOn].map(platformName).join(", ")} /> : null}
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
              : "It's already live on every marketplace you've connected. Connect more under Settings → Platforms on Crossly."
          }
        />
      ) : null}
    </Form>
  );
}
