import RecordList from "./components/RecordList";
import { SALE_ORDER_CONFIG } from "./models/sale-order";

export default function Command() {
  return <RecordList config={SALE_ORDER_CONFIG} />;
}
