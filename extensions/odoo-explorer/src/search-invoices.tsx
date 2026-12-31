import RecordList from "./components/RecordList";
import { INVOICE_CONFIG } from "./models/invoice";

export default function Command() {
  return <RecordList config={INVOICE_CONFIG} />;
}
