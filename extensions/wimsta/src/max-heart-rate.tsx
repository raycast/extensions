import { CalcForm } from "./lib/CalcForm";
import { age, sex } from "./lib/fields";

export default function Command() {
  return <CalcForm calculator="max-heart-rate" title="Max Heart Rate" fields={[age, sex]} />;
}
