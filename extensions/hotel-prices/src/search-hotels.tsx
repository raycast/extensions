import {
  Action,
  ActionPanel,
  Color,
  Form,
  getPreferenceValues,
  Icon,
  LaunchProps,
  List,
  useNavigation,
} from "@raycast/api";
import { FormValidation, useForm, usePromise } from "@raycast/utils";
import { useRef, useState } from "react";
import {
  compareSites,
  Hotel,
  isoDay,
  nightsText,
  priceText,
  ratingText,
  Search,
  searchHotels,
  sortHotels,
  SortOrder,
  summary,
} from "./hotels";

const CURRENCIES = [
  "USD",
  "EUR",
  "GBP",
  "AUD",
  "CAD",
  "CHF",
  "CZK",
  "DKK",
  "HUF",
  "INR",
  "JPY",
  "NOK",
  "NZD",
  "PLN",
  "SEK",
];

// Calendar days, not 24-hour steps: stays right across daylight saving changes.
function inDays(n: number): Date {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return d;
}

function Sites({ hotel, search }: { hotel: Hotel; search: Search }) {
  const { apifyToken } = getPreferenceValues<Preferences>();
  const abortable = useRef<AbortController>(null);
  const { data, isLoading, error, revalidate } = usePromise(
    (id: string, s: Search) => compareSites(id, s, apifyToken, abortable.current?.signal),
    [hotel.hotelId ?? "", search],
    { abortable },
  );
  return (
    <List isLoading={isLoading} navigationTitle={hotel.name} searchBarPlaceholder="Filter booking sites">
      {!data?.length && (
        <List.EmptyView
          icon={error ? Icon.Warning : Icon.Globe}
          title={
            isLoading ? "Asking the booking sites…" : error ? "No answer" : "No booking-site prices for these dates"
          }
          description={error?.message}
          actions={
            !isLoading && (
              <ActionPanel>
                <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={revalidate} />
              </ActionPanel>
            )
          }
        />
      )}
      <List.Section title={`${search.checkIn}, ${nightsText(search.nights)}`}>
        {data?.map((o, i) => {
          const night = priceText(o.pricePerNightDisplay, o.pricePerNight, search.currency);
          const total = priceText(o.totalPriceDisplay, o.totalPrice, search.currency);
          return (
            <List.Item
              key={`${o.vendor}-${i}`}
              title={o.vendor}
              subtitle={o.freeCancellationUntil ? `Free cancellation until ${o.freeCancellationUntil}` : undefined}
              accessories={[
                ...(o.isOfficialSite ? [{ tag: { value: "Official site", color: Color.Blue } }] : []),
                ...(night ? [{ text: `${night} / night` }] : []),
                { tag: { value: total ?? "No price", color: i === 0 ? Color.Green : Color.SecondaryText } },
              ]}
              actions={
                <ActionPanel>
                  {o.bookingUrl && <Action.OpenInBrowser title="Open Offer" icon={Icon.Globe} url={o.bookingUrl} />}
                  <Action.CopyToClipboard
                    title="Copy Price"
                    icon={Icon.Clipboard}
                    content={`${hotel.name}: ${total ?? "no price"} on ${o.vendor}, ${search.checkIn}, ${nightsText(search.nights)}`}
                  />
                </ActionPanel>
              }
            />
          );
        })}
      </List.Section>
    </List>
  );
}

function Results({ search }: { search: Search }) {
  const { apifyToken } = getPreferenceValues<Preferences>();
  const [order, setOrder] = useState<SortOrder>("google");
  const abortable = useRef<AbortController>(null);
  const { data, isLoading, error, revalidate } = usePromise(
    (s: Search) => searchHotels(s, apifyToken, abortable.current?.signal),
    [search],
    { abortable },
  );
  return (
    <List
      isLoading={isLoading}
      navigationTitle={`Hotels: ${search.place}`}
      searchBarPlaceholder="Filter hotels by name"
      searchBarAccessory={
        <List.Dropdown tooltip="Sort" onChange={(v) => setOrder(v as SortOrder)}>
          <List.Dropdown.Item title="Google's Order" value="google" />
          <List.Dropdown.Item title="Lowest Price" value="price" />
          <List.Dropdown.Item title="Best Rating" value="rating" />
        </List.Dropdown>
      }
    >
      {!data?.length && (
        <List.EmptyView
          icon={error ? Icon.Warning : Icon.House}
          title={
            isLoading
              ? "Searching hotels…"
              : error
                ? "The search did not work"
                : "No hotels with a price for these dates"
          }
          description={
            error ? error.message : isLoading ? "This takes about 10 seconds" : "Try other dates or a larger place"
          }
          actions={
            !isLoading && (
              <ActionPanel>
                <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={revalidate} />
              </ActionPanel>
            )
          }
        />
      )}
      <List.Section title={`${search.checkIn}, ${nightsText(search.nights)}`}>
        {sortHotels(data ?? [], order).map((h, i) => {
          const night = priceText(h.pricePerNightDisplay, h.pricePerNight, search.currency);
          const total = priceText(h.totalPriceDisplay, h.totalPrice, search.currency);
          return (
            <List.Item
              key={h.hotelId ?? `${h.name}-${i}`}
              title={h.name}
              subtitle={h.hotelClass ?? undefined}
              accessories={[
                ...(h.dealLabel ? [{ tag: { value: h.dealLabel, color: Color.Green } }] : []),
                ...(ratingText(h) ? [{ icon: Icon.Star, text: ratingText(h) }] : []),
                {
                  text: night ? `${night} / night` : "No price",
                  tooltip: total ? `${total} for ${nightsText(search.nights)}` : undefined,
                },
              ]}
              actions={
                <ActionPanel>
                  {h.hotelId && (
                    <Action.Push
                      title="Compare Booking Sites"
                      icon={Icon.Coins}
                      target={<Sites hotel={h} search={search} />}
                    />
                  )}
                  {h.googleHotelsUrl && (
                    <Action.OpenInBrowser title="Open in Google Hotels" icon={Icon.Globe} url={h.googleHotelsUrl} />
                  )}
                  {h.website && <Action.OpenInBrowser title="Open Hotel Website" icon={Icon.House} url={h.website} />}
                  {h.googleMapsUrl && (
                    <Action.OpenInBrowser title="Show on Map" icon={Icon.Map} url={h.googleMapsUrl} />
                  )}
                  <Action.CopyToClipboard title="Copy Summary" icon={Icon.Clipboard} content={summary(h, search)} />
                </ActionPanel>
              }
            />
          );
        })}
      </List.Section>
    </List>
  );
}

type Values = {
  place: string;
  checkIn: Date | null;
  nights: string;
  adults: string;
  currency: string;
  maxHotels: string;
};

const wholeNumber = (max: number) => (v?: string) =>
  /^\d+$/.test(v?.trim() ?? "") && Number(v) >= 1 && Number(v) <= max ? undefined : `A number from 1 to ${max}`;

export default function Command(props: LaunchProps<{ arguments: Arguments.SearchHotels }>) {
  const { push } = useNavigation();
  const { handleSubmit, itemProps } = useForm<Values>({
    onSubmit: (v) =>
      push(
        <Results
          search={{
            place: v.place.trim(),
            checkIn: isoDay(v.checkIn as Date),
            nights: Number(v.nights),
            adults: Number(v.adults),
            currency: v.currency,
            maxHotels: Number(v.maxHotels),
          }}
        />,
      ),
    initialValues: { place: props.arguments.place, checkIn: inDays(14), nights: "2", adults: "2" },
    validation: {
      place: (v) => (v?.trim() ? undefined : "Type a city or a place"),
      checkIn: FormValidation.Required,
      nights: wholeNumber(30),
      adults: wholeNumber(6),
    },
  });
  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Search Hotels" icon={Icon.MagnifyingGlass} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.TextField title="Place" placeholder="Barcelona, or hotels near Times Square" {...itemProps.place} />
      <Form.DatePicker title="Check-In" type={Form.DatePicker.Type.Date} min={new Date()} {...itemProps.checkIn} />
      <Form.TextField title="Nights" placeholder="Number of nights" {...itemProps.nights} />
      <Form.TextField title="Adults" placeholder="Number of adults" {...itemProps.adults} />
      <Form.Dropdown title="Currency" storeValue {...itemProps.currency}>
        {CURRENCIES.map((c) => (
          <Form.Dropdown.Item key={c} value={c} title={c} />
        ))}
      </Form.Dropdown>
      <Form.Dropdown
        title="Hotels to Show"
        info="Each hotel with a price uses about $0.0025 of your Apify credit."
        storeValue
        {...itemProps.maxHotels}
      >
        {["10", "20", "50"].map((n) => (
          <Form.Dropdown.Item key={n} value={n} title={n} />
        ))}
      </Form.Dropdown>
    </Form>
  );
}
