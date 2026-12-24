import RecordList from "./components/RecordList";
import { PRODUCT_CONFIG } from "./models/product";

export default function Command() {
  return <RecordList config={PRODUCT_CONFIG} />;
}
