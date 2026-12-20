import { Action, ActionPanel, Alert, Color, confirmAlert, Icon, List, showToast, Toast, Keyboard } from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { toDataURL } from "qrcode";
import { useState } from "react";
import { formatAmount, formatDateTime } from "./format";
import { LoadError } from "./load-error";
import { mollie, PaymentLink, useList, withFound, withMollie } from "./mollie";
import { PaymentsList } from "./payments-list";

function priceLabel(link: PaymentLink) {
  if (link.amount) return formatAmount(link.amount);
  return link.minimumAmount ? `From ${formatAmount(link.minimumAmount)}` : "Any amount";
}

function state(link: PaymentLink): { value: string; color: Color } {
  if (link.archived) return { value: "Archived", color: Color.SecondaryText };
  if (link.expiresAt && new Date(link.expiresAt) < new Date()) return { value: "Expired", color: Color.SecondaryText };
  if (link.paidAt && !link.reusable) return { value: "Paid", color: Color.Green };
  return { value: "Active", color: Color.Blue };
}

/** Split-view detail: a small QR to scan, then the facts. */
function LinkDetail({ link, qr }: { link: PaymentLink; qr?: string }) {
  const url = link._links.paymentLink.href;
  const { Label, TagList, Link, Separator } = List.Item.Detail.Metadata;
  const status = state(link);

  return (
    <List.Item.Detail
      isLoading={!qr}
      markdown={qr ? `![QR code for ${url}](${qr})` : ""}
      metadata={
        <List.Item.Detail.Metadata>
          <Label title="Amount" text={priceLabel(link)} />
          <Label title="Can be paid" text={link.reusable ? "More than once" : "Once"} />
          <TagList title="Status">
            <TagList.Item text={status.value} color={status.color} />
            {link.mode === "test" && <TagList.Item text="Test" color={Color.Orange} />}
          </TagList>
          <Separator />
          <Link title="Link" text={url.replace(/^https:\/\//, "")} target={url} />
          <Label title="Created" text={formatDateTime(link.createdAt)} />
          {link.expiresAt && <Label title="Expires" text={formatDateTime(link.expiresAt)} />}
          {link.paidAt && <Label title="Last paid" text={formatDateTime(link.paidAt)} />}
        </List.Item.Detail.Metadata>
      }
    />
  );
}

/** `found`: a link to select, shown even when it is older than the loaded pages. */
export function PaymentLinksList({ found }: { found?: PaymentLink }) {
  const [filter, setFilter] = useState(found ? "all" : "active");
  const [selected, setSelected] = useState<string | null>(found?.id ?? null);
  const fetched = useList<PaymentLink>("/payment-links");
  const { isLoading, pagination, error } = fetched;
  // A found link may be older than the loaded pages: refetch it too, and drop it once deleted.
  const [current, setCurrent] = useState(found);
  const data = withFound(fetched.data ?? [], current);
  function revalidate(deleted?: PaymentLink) {
    fetched.revalidate();
    if (!current) return;
    if (deleted?.id === current.id) return setCurrent(undefined);
    mollie<PaymentLink>(`/payment-links/${current.id}`).then(setCurrent, () => setCurrent(undefined));
  }
  const selectedUrl = data.find((link) => link.id === selected)?._links.paymentLink.href;
  const { data: qr } = usePromise(
    async (url?: string) =>
      url ? toDataURL(url, { width: 120, margin: 1, color: { dark: "#000000", light: "#ffffff" } }) : undefined,
    [selectedUrl],
  );
  const links = data.filter((link) => {
    const value = state(link).value;
    if (filter === "active") return value === "Active";
    return filter === "all" || value === "Archived";
  });

  async function setArchived(link: PaymentLink, archived: boolean) {
    const toast = await showToast(Toast.Style.Animated, archived ? "Archiving…" : "Restoring…");
    try {
      await mollie(`/payment-links/${link.id}`, { method: "PATCH", body: { archived } });
      Object.assign(toast, { style: Toast.Style.Success, title: archived ? "Link archived" : "Link restored" });
      revalidate();
    } catch (error) {
      showFailureToast(error, { title: "Couldn't update link" });
    }
  }

  async function remove(link: PaymentLink) {
    const confirmed = await confirmAlert({
      title: "Delete this payment link?",
      message: "Only links that were never opened can be deleted. Archive it otherwise.",
      primaryAction: { title: "Delete", style: Alert.ActionStyle.Destructive },
    });
    if (!confirmed) return;
    try {
      await mollie(`/payment-links/${link.id}`, { method: "DELETE" });
      await showToast(Toast.Style.Success, "Link deleted");
      revalidate(link);
    } catch (error) {
      showFailureToast(error, { title: "Couldn't delete link" });
    }
  }

  return (
    <List
      isLoading={isLoading}
      pagination={pagination}
      isShowingDetail={links.length > 0}
      selectedItemId={found?.id}
      onSelectionChange={setSelected}
      searchBarPlaceholder="Search payment links"
      searchBarAccessory={
        <List.Dropdown tooltip="Filter" value={filter} onChange={setFilter}>
          <List.Dropdown.Item title="Active Links" value="active" />
          <List.Dropdown.Item title="Archived Links" value="archived" />
          <List.Dropdown.Item title="All Links" value="all" />
        </List.Dropdown>
      }
    >
      {error && !data.length ? (
        <LoadError error={error} onRetry={() => revalidate()} />
      ) : (
        <List.EmptyView icon={Icon.Link} title={data.length ? "No matching links" : "No payment links yet"} />
      )}
      {links.map((link) => {
        const url = link._links.paymentLink.href;
        return (
          <List.Item
            key={link.id}
            id={link.id}
            title={link.description || "No description"}
            keywords={[link.id, url]}
            accessories={[
              link.reusable ? { icon: Icon.Repeat, tooltip: "Can be paid more than once" } : {},
              { text: priceLabel(link) },
            ]}
            detail={<LinkDetail link={link} qr={link.id === selected ? qr : undefined} />}
            actions={
              <ActionPanel>
                <Action.CopyToClipboard title="Copy Link" content={url} />
                <Action.Paste title="Paste Link" content={url} shortcut={{ modifiers: ["cmd", "shift"], key: "v" }} />
                <Action.OpenInBrowser title="Open Link" url={url} shortcut={Keyboard.Shortcut.Common.Open} />
                <Action.Push
                  title="View Payments"
                  icon={Icon.List}
                  shortcut={{ modifiers: ["cmd", "shift"], key: "p" }}
                  target={<PaymentsList path={`/payment-links/${link.id}/payments`} title={link.description} />}
                />
                <ActionPanel.Section>
                  <Action
                    title={link.archived ? "Restore Link" : "Archive Link"}
                    icon={link.archived ? Icon.ArrowCounterClockwise : Icon.Tray}
                    shortcut={{ modifiers: ["cmd", "shift"], key: "a" }}
                    onAction={() => setArchived(link, !link.archived)}
                  />
                  <Action
                    title="Delete Link"
                    icon={Icon.Trash}
                    style={Action.Style.Destructive}
                    shortcut={{ modifiers: ["ctrl"], key: "x" }}
                    onAction={() => remove(link)}
                  />
                  <Action.CopyToClipboard
                    title="Copy Link ID"
                    content={link.id}
                    shortcut={Keyboard.Shortcut.Common.Copy}
                  />
                </ActionPanel.Section>
              </ActionPanel>
            }
          />
        );
      })}
    </List>
  );
}

export default withMollie(() => <PaymentLinksList />);
