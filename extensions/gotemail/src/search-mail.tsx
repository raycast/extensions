import { usePromise } from "@raycast/utils";
import { useState } from "react";
import { inbox, search } from "./gotemail";
import { MessageList } from "./messages";

/// GotEmail's search from Raycast: the inboxes' newest until words are typed.
export default function Command() {
  const [text, setText] = useState("");
  const { data, isLoading, error, revalidate } = usePromise(
    (query: string) => (query.trim() ? search(query) : inbox(false)),
    [text],
  );
  return (
    <MessageList
      messages={data}
      isLoading={isLoading}
      error={error}
      revalidate={revalidate}
      searchText={text}
      onSearchTextChange={setText}
      emptyTitle={text.trim() ? "No mail found" : "No mail"}
    />
  );
}
