import { MessageList } from "./components/MessageList";

export default function Command() {
  return <MessageList unreadInboxOnly searchBarPlaceholder="Filter unread mail" />;
}
