import {
  Action,
  ActionPanel,
  Alert,
  Color,
  confirmAlert,
  Form,
  Icon,
  Keyboard,
  List,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { useFetch, useForm } from "@raycast/utils";
import { useState } from "react";

import { apiUrl, authHeaders, insecureUrlError, type Offer, parseResponse, request, webUrl } from "./lib/api";
import { ErrorEmptyView, reportError } from "./lib/errors";
import { escapeMarkdown, formatCents, formatDateTime, parseAmountCents, statusColor, titleCase } from "./lib/format";

const STATUSES = [
  { value: "pending", title: "Pending" },
  { value: "", title: "All Offers" },
  { value: "accepted", title: "Accepted" },
  { value: "countered", title: "Countered" },
  { value: "declined", title: "Declined" },
  { value: "expired", title: "Expired" },
];

const offersUrl = () => `${webUrl()}/inbox/offers`;

function offerTitle(offer: Offer): string {
  if (offer.items.length === 0) return "Offer";
  if (offer.isBundle) return `Bundle of ${offer.items.length}: ${offer.items[0].title ?? "item"}…`;
  return offer.items[0].title ?? "Untitled listing";
}

type Respond = { action: "accept" } | { action: "decline" } | { action: "counter"; counterCents: number };

async function respond(offer: Offer, body: Respond): Promise<boolean> {
  const verb = body.action === "accept" ? "Accepting" : body.action === "decline" ? "Declining" : "Sending counter";
  const toast = await showToast({ style: Toast.Style.Animated, title: `${verb}…` });
  try {
    await request("POST", `/offers/${offer.id}/respond`, { body });
    toast.style = Toast.Style.Success;
    toast.title =
      body.action === "accept"
        ? `Accepted ${formatCents(offer.amountCents)}`
        : body.action === "decline"
          ? "Offer declined"
          : `Countered at ${formatCents(body.counterCents)}`;
    return true;
  } catch (error) {
    toast.hide();
    await reportError(error, "Couldn't answer the offer");
    return false;
  }
}

export default function Offers() {
  const [status, setStatus] = useState("pending");
  // An unusable Crossly URL preference: nothing is requested and the view says so.
  const urlError = insecureUrlError();
  const { data, isLoading, error, revalidate } = useFetch<{ offers: Offer[] }, undefined, Offer[]>(
    apiUrl("/offers", { status: status || undefined, limit: 200 }),
    {
      headers: authHeaders(),
      parseResponse: parseResponse<{ offers: Offer[] }>,
      mapResult: (result: { offers: Offer[] }) => ({ data: result.offers }),
      execute: !urlError,
      keepPreviousData: true,
      onError: (e) => reportError(e, "Couldn't load offers"),
    },
  );
  const offers = (!urlError && data) || [];
  const failure = urlError ?? error;

  return (
    <List
      isLoading={isLoading}
      isShowingDetail={offers.length > 0}
      searchBarPlaceholder="Filter offers by item"
      searchBarAccessory={
        <List.Dropdown tooltip="Status" onChange={setStatus} defaultValue="pending">
          {STATUSES.map((s) => (
            <List.Dropdown.Item key={s.value || "all"} value={s.value} title={s.title} />
          ))}
        </List.Dropdown>
      }
    >
      {failure && offers.length === 0 ? (
        <ErrorEmptyView error={failure} onRetry={revalidate} />
      ) : (
        <List.EmptyView
          icon={Icon.SpeechBubble}
          title={status === "pending" ? "No Pending Offers" : "No Offers"}
          description="Buyer offers on your Crossly marketplace listings show up here."
        />
      )}
      {offers.map((offer) => (
        <OfferItem key={offer.id} offer={offer} onChange={revalidate} />
      ))}
    </List>
  );
}

function OfferItem({ offer, onChange }: { offer: Offer; onChange: () => void }) {
  const pending = offer.status === "pending" && new Date(offer.expiresAt).getTime() > Date.now();
  const asking = offer.listedTotalCents ?? offer.items.reduce((sum, i) => sum + i.priceCents, 0);
  const pct = asking > 0 ? Math.round((offer.amountCents / asking) * 100) : null;

  async function accept() {
    const ok = await confirmAlert({
      title: `Accept ${formatCents(offer.amountCents)}?`,
      message: `The buyer can then check out "${offerTitle(offer)}" at this price.`,
      primaryAction: { title: "Accept" },
    });
    if (ok && (await respond(offer, { action: "accept" }))) onChange();
  }

  async function decline() {
    const ok = await confirmAlert({
      title: "Decline This Offer?",
      message: `${formatCents(offer.amountCents)} for "${offerTitle(offer)}".`,
      primaryAction: { title: "Decline", style: Alert.ActionStyle.Destructive },
    });
    if (ok && (await respond(offer, { action: "decline" }))) onChange();
  }

  return (
    <List.Item
      title={offerTitle(offer)}
      keywords={offer.items.map((i) => i.title ?? "").filter(Boolean)}
      icon={offer.isBundle ? Icon.Layers : Icon.Tag}
      accessories={[
        { text: formatCents(offer.amountCents) },
        { tag: { value: titleCase(offer.status), color: statusColor(offer.status) } },
      ]}
      detail={
        <List.Item.Detail
          markdown={offer.message ? `> ${escapeMarkdown(offer.message).replace(/\r?\n/g, "\n> ")}` : undefined}
          metadata={
            <List.Item.Detail.Metadata>
              <List.Item.Detail.Metadata.Label title="Offer" text={formatCents(offer.amountCents)} />
              <List.Item.Detail.Metadata.Label
                title="Asking"
                text={`${formatCents(asking)}${pct !== null ? ` (offer is ${pct}%)` : ""}`}
              />
              <List.Item.Detail.Metadata.TagList title="Status">
                <List.Item.Detail.Metadata.TagList.Item
                  text={titleCase(offer.status)}
                  color={statusColor(offer.status)}
                />
              </List.Item.Detail.Metadata.TagList>
              {offer.parentOfferId ? <List.Item.Detail.Metadata.Label title="Type" text="Counteroffer" /> : null}
              <List.Item.Detail.Metadata.Label title="Received" text={formatDateTime(offer.createdAt)} />
              {offer.status === "pending" ? (
                <List.Item.Detail.Metadata.Label title="Expires" text={formatDateTime(offer.expiresAt)} />
              ) : null}
              <List.Item.Detail.Metadata.Separator />
              {offer.items.map((item) => (
                <List.Item.Detail.Metadata.Label
                  key={item.slug}
                  title={item.title ?? "Item"}
                  text={`${formatCents(item.priceCents)}${item.active ? "" : " · no longer active"}`}
                />
              ))}
            </List.Item.Detail.Metadata>
          }
        />
      }
      actions={
        <ActionPanel>
          {pending ? (
            <ActionPanel.Section>
              <Action title="Accept Offer" icon={{ source: Icon.Check, tintColor: Color.Green }} onAction={accept} />
              <Action.Push
                title="Counter Offer"
                icon={Icon.ArrowCounterClockwise}
                shortcut={Keyboard.Shortcut.Common.Edit}
                target={<CounterForm offer={offer} asking={asking} onDone={onChange} />}
              />
              <Action
                title="Decline Offer"
                icon={Icon.XMarkCircle}
                style={Action.Style.Destructive}
                shortcut={Keyboard.Shortcut.Common.Remove}
                onAction={decline}
              />
            </ActionPanel.Section>
          ) : null}
          <Action.OpenInBrowser title="Open Offers in Crossly" url={offersUrl()} />
          <Action
            title="Refresh"
            icon={Icon.ArrowClockwise}
            shortcut={Keyboard.Shortcut.Common.Refresh}
            onAction={onChange}
          />
        </ActionPanel>
      }
    />
  );
}

function CounterForm({ offer, asking, onDone }: { offer: Offer; asking: number; onDone: () => void }) {
  const { pop } = useNavigation();
  const suggested = asking > offer.amountCents ? Math.round((asking + offer.amountCents) / 2) : asking;
  const { handleSubmit, itemProps } = useForm<{ amount: string }>({
    initialValues: { amount: suggested > 0 ? (suggested / 100).toFixed(2) : "" },
    async onSubmit(values) {
      const counterCents = parseAmountCents(values.amount);
      if (counterCents === null) return;
      if (await respond(offer, { action: "counter", counterCents })) {
        onDone();
        pop();
      }
    },
    validation: {
      amount: (value) => {
        const cents = parseAmountCents(value);
        if (cents === null) return "Enter an amount, e.g. 40.00";
        if (cents <= offer.amountCents) return "A counter should be above the buyer's offer";
        return undefined;
      },
    },
  });

  return (
    <Form
      navigationTitle="Counter Offer"
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Send Counter" icon={Icon.ArrowCounterClockwise} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.Description title="Item" text={offerTitle(offer)} />
      <Form.Description title="Buyer Offered" text={formatCents(offer.amountCents)} />
      <Form.Description title="Asking" text={formatCents(asking)} />
      <Form.TextField
        title="Your Counter"
        placeholder="40.00"
        info="Total for the whole set, in USD."
        {...itemProps.amount}
      />
    </Form>
  );
}
