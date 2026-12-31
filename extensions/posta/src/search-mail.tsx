import { MessageList } from "./components/MessageList";

export default function Command() {
  return <MessageList unreadInboxOnly={false} searchBarPlaceholder="Search subject, sender or text" />;
}
