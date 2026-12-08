import { Action, ActionPanel, Icon, List } from "@raycast/api";
import type { BookingLink, BookingPage } from "shipmail";
import type { ReactElement } from "react";

import { AccountActions } from "./components/account-actions";
import { ListEmptyView } from "./components/list-empty-view";
import { LoadingView } from "./components/loading-view";
import { SessionGate } from "./components/session-gate";
import { useDiskData } from "./lib/cache";
import { collect } from "./lib/mail";
import type { Session, ViewSession } from "./lib/session";

type BookingItem = { readonly id: string; readonly name: string; readonly url: string; readonly detail: string };

function pageItem(page: BookingPage): BookingItem | null {
  if (!page.active || !page.url) return null;
  return { id: page.id, name: page.name, url: page.url, detail: `${page.duration_minutes} min · ${page.mailbox}` };
}

function linkItem(link: BookingLink): BookingItem | null {
  if (!link.url) return null;
  const expires = link.expires_at ? ` · until ${new Date(link.expires_at).toLocaleDateString()}` : "";
  return { id: link.id, name: link.name, url: link.url, detail: `${link.duration_minutes} min${expires}` };
}

async function loadBooking(session: Session) {
  const [pages, links] = await Promise.all([
    collect(session.client.bookingPages.listAutoPaginating({ limit: 100 })),
    collect(session.client.bookingLinks.listAutoPaginating({ status: "open", limit: 100 })),
  ]);
  return {
    pages: pages.flatMap((page) => pageItem(page) ?? []),
    links: links.flatMap((link) => linkItem(link) ?? []),
  };
}

function BookingSection(props: {
  readonly title: string;
  readonly items: readonly BookingItem[];
  readonly session: ViewSession;
}): ReactElement {
  return (
    <List.Section title={props.title}>
      {props.items.map((item) => (
        <List.Item
          key={item.id}
          icon={Icon.Calendar}
          title={item.name}
          subtitle={item.url.replace(/^https:\/\//, "")}
          accessories={[{ text: item.detail }]}
          actions={
            <ActionPanel>
              <Action.CopyToClipboard title="Copy Link" content={item.url} />
              <Action.OpenInBrowser url={item.url} />
              <AccountActions command="copy-booking-link" session={props.session} />
            </ActionPanel>
          }
        />
      ))}
    </List.Section>
  );
}

function BookingLinks(props: { readonly session: ViewSession }): ReactElement {
  const { session } = props;
  const { data, isLoading, error, revalidate } = useDiskData(
    session,
    ["booking"],
    () => loadBooking(session),
    { pages: [], links: [] },
    (shown) => (shown.pages.length + shown.links.length > 0 ? { permission: "booking_pages", session } : undefined),
  );
  return (
    <List isLoading={isLoading} searchBarPlaceholder="Filter booking pages">
      {isLoading ? (
        <LoadingView title="Loading your booking pages…" />
      ) : (
        <ListEmptyView
          error={error}
          title={error ? "Could not load booking pages" : "No booking pages"}
          description={error?.message ?? "Create a booking page in Shipmail to share it from here."}
          permission="booking_pages"
          command="copy-booking-link"
          session={session}
          onRetry={revalidate}
        />
      )}
      <BookingSection title="Booking Pages" items={data.pages} session={session} />
      <BookingSection title="Booking Links" items={data.links} session={session} />
    </List>
  );
}

export default function Command(): ReactElement {
  return <SessionGate command="copy-booking-link">{(session) => <BookingLinks session={session} />}</SessionGate>;
}
