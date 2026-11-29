import { CalcForm } from "./lib/CalcForm";
import { age, height, sex, weight } from "./lib/fields";

export default function Command() {
  return (
    <CalcForm
      calculator="body-fat"
      title="Body Fat"
      fields={[
        sex,
        height,
        { ...weight, required: false },
        { ...age, required: false },
        {
          id: "waist_cm",
          kind: "number",
          example: 85,
          title: "Waist",
          measure: "length",
          info: "Natural waist, narrowest point",
        },
        {
          id: "neck_cm",
          kind: "number",
          example: 38,
          title: "Neck",
          measure: "length",
          info: "Below the larynx (US Navy)",
        },
        {
          id: "hip_cm",
          kind: "number",
          example: 100,
          title: "Hips",
          measure: "length",
          info: "Widest point (US Navy women)",
        },
        {
          id: "abdomen_cm",
          kind: "number",
          example: 90,
          title: "Abdomen",
          measure: "length",
          info: "At the navel (US Navy men)",
        },
      ]}
    />
  );
}
