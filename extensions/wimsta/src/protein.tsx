import { CalcForm } from "./lib/CalcForm";
import { bodyFat, weight } from "./lib/fields";

export default function Command() {
  return <CalcForm calculator="protein" title="Protein" fields={[weight, bodyFat]} />;
}
