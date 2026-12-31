import RecordList from "./components/RecordList";
import { CONTACT_CONFIG } from "./models/contact";

export default function Command() {
  return <RecordList config={CONTACT_CONFIG} />;
}
