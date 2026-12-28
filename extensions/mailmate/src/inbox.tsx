import { MailList } from "./components/mail-list";

/** The newest messages of the inbox chosen in the dropdown, or of all inboxes. */
export default function Inbox() {
  return <MailList mode="inbox" />;
}
