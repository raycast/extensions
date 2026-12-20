import { usePromise } from "@raycast/utils";
import { inbox } from "./gotemail";
import { MessageList } from "./messages";

/// The unread mail of all the inboxes.
export default function Command() {
  const { data, isLoading, error, revalidate } = usePromise(() => inbox(true, 200));
  return (
    <MessageList
      messages={data}
      isLoading={isLoading}
      error={error}
      revalidate={revalidate}
      emptyTitle="No unread mail"
    />
  );
}
