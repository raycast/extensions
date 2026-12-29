import { Icon, List } from "@raycast/api";
import { OpenActions, picture, SearchList } from "./shared";
import { searchLaunches } from "./zinnhub";

export default function Command() {
  return (
    <SearchList
      kind="launches"
      search={searchLaunches}
      placeholder="Search launches by name or tagline"
      start="Launched Today"
      all={(q) => (q ? `/launches/?q=${q}` : "/launches/today/")}
      row={(x) => (
        <List.Item
          key={x.id}
          icon={picture(x.image, Icon.Rocket)}
          title={x.name}
          subtitle={x.tagline}
          accessories={[
            ...(x.category ? [{ text: x.category }] : []),
            { icon: Icon.ArrowUp, text: String(x.votes), tooltip: "Votes" },
          ]}
          actions={<OpenActions url={x.url} copy={{ title: "Copy Name", content: x.name }} />}
        />
      )}
    />
  );
}
