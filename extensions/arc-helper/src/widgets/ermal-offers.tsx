import { Action, ActionPanel, Icon, Widget } from "@raycast/api";
import { useFetch } from "@raycast/utils";
import { API, MetaForgeUrl, TradersResponse } from "../api";
import { formatNumber } from "../format";
import { OFFER_STATUS, offerStatus, offerTiming } from "../offers";
import { itemIcon, useNow } from "../ui";
import { CardActions, OpenCommandAction, RETRY_HINT } from "../widget-actions";

export default function ErmalOffers() {
  const { isLoading, data, error, revalidate } = useFetch<TradersResponse>(API.traders, { keepPreviousData: true });
  const now = useNow();

  // Running offers first, ending soonest first, then upcoming ones by start; expired offers are left out.
  const offers = (data?.ermal?.offers ?? [])
    .map((offer) => ({ offer, status: offerStatus(offer, now) }))
    .filter(({ status }) => status !== "expired")
    .sort(
      (a, b) =>
        Number(b.status === "active") - Number(a.status === "active") ||
        Date.parse(a.status === "active" ? a.offer.offer_end : a.offer.offer_start) -
          Date.parse(b.status === "active" ? b.offer.offer_end : b.offer.offer_start),
    )
    .slice(0, 12);
  const failed = !!error && !data;

  const openTraders = <OpenCommandAction title="Open Traders" command="traders" icon={Icon.Person} />;

  return (
    <Widget.List
      isLoading={isLoading}
      layout="rows"
      actions={<CardActions open={openTraders} onRetry={revalidate} failed={failed} />}
    >
      {offers.map(({ offer, status }) => (
        <Widget.List.Item
          key={offer.id}
          id={offer.id}
          icon={itemIcon(offer.item?.icon, Icon.Switch)}
          title={offer.offer_title}
          subtitle={offer.coin_cost > 0 ? `${formatNumber(offer.coin_cost)} coins` : undefined}
          accessories={[{ text: { value: offerTiming(offer, now), color: OFFER_STATUS[status].color } }]}
          actions={
            <ActionPanel>
              {offer.item && <Action.OpenInBrowser title="Open Item" url={MetaForgeUrl.item(offer.item.id)} />}
              {openTraders}
            </ActionPanel>
          }
        />
      ))}
      <Widget.EmptyState
        title={failed ? "Couldn't load Ermal's offers" : "No offers right now"}
        subtitle={failed ? `MetaForge may be unavailable. ${RETRY_HINT}` : undefined}
      />
    </Widget.List>
  );
}
