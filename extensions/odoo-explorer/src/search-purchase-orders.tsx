import RecordList from "./components/RecordList";
import { PURCHASE_ORDER_CONFIG } from "./models/purchase-order";

export default function Command() {
  return <RecordList config={PURCHASE_ORDER_CONFIG} />;
}
