import View from "./components/view";
import { ListQueryCommand } from "./components/command";
import { unreadQuery } from "./lib/unread";

export default function Command() {
  return (
    <View>
      <ListQueryCommand baseQuery={[unreadQuery]} sectionTitle="Unread Mails" emptyMessage="No unread Mails 🤗" />
    </View>
  );
}
