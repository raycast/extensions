import { useState } from "react";
import { useViewOptions } from "./hooks/useViewOptions";
import { QueryWorldListLayout } from "./components/query-world-list-layout";
import { QueryWorldGridLayout } from "./components/query-world-grid-layout";

export default function QueryWorldTime() {
  const { layout } = useViewOptions();
  // Kept here, because Raycast keeps the search bar and its dropdown when the layout switches.
  const [tag, setTag] = useState<string>("");
  const [searchText, setSearchText] = useState<string>("");
  const props = { tag, setTag, searchText, setSearchText };
  return layout === "List" ? <QueryWorldListLayout {...props} /> : <QueryWorldGridLayout {...props} />;
}
