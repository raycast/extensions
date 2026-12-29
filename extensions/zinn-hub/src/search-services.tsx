import { Icon, List } from "@raycast/api";
import { OpenActions, picture, SearchList } from "./shared";
import { searchListings } from "./zinnhub";

export default function Command() {
  return (
    <SearchList
      kind="services"
      search={searchListings}
      placeholder="Search services, for example logo design"
      all={(q) => (q ? `/search/?q=${q}` : "/search/")}
      row={(x) => (
        <List.Item
          key={x.id}
          icon={picture(x.image, Icon.Person)}
          title={x.title}
          subtitle={x.seller}
          accessories={[
            ...(x.delivery ? [{ icon: Icon.Clock, text: x.delivery, tooltip: "Delivery time" }] : []),
            ...(x.rating ? [{ icon: Icon.Star, text: x.rating, tooltip: "Rating and number of reviews" }] : []),
            ...(x.price ? [{ tag: x.price, tooltip: "Price from" }] : []),
          ]}
          actions={<OpenActions url={x.url} copy={{ title: "Copy Title", content: x.title }} />}
        />
      )}
    />
  );
}
