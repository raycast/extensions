import { CalcForm } from "./lib/CalcForm";
import { height, weight } from "./lib/fields";

export default function Command() {
  return <CalcForm calculator="bmi" title="BMI" fields={[weight, height]} />;
}
