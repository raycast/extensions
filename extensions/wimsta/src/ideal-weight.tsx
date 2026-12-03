import { CalcForm } from "./lib/CalcForm";
import { height, sex } from "./lib/fields";

export default function Command() {
  return <CalcForm calculator="ideal-weight" title="Ideal Weight" fields={[sex, height]} />;
}
