import { CalcForm } from "./lib/CalcForm";
import { age, bodyFat, height, sex, weight } from "./lib/fields";

export default function Command() {
  return (
    <CalcForm
      calculator="tdee"
      title="TDEE"
      fields={[
        sex,
        weight,
        height,
        age,
        {
          id: "activity",
          kind: "dropdown",
          title: "Activity",
          default: "light",
          options: [
            { title: "Sedentary · ×1.2", value: "sedentary" },
            { title: "Lightly active · ×1.375", value: "light" },
            { title: "Moderately active · ×1.55", value: "moderate" },
            { title: "Very active · ×1.725", value: "extra" },
            { title: "Extra active · ×1.9", value: "extreme" },
          ],
        },
        bodyFat,
      ]}
    />
  );
}
