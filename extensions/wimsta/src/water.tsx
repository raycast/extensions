import { CalcForm } from "./lib/CalcForm";
import { sex, weight } from "./lib/fields";

export default function Command() {
  return (
    <CalcForm
      calculator="water"
      title="Water Intake"
      fields={[
        sex,
        weight,
        {
          id: "activity",
          kind: "dropdown",
          title: "Activity",
          default: "moderate",
          options: [
            { title: "Sedentary", value: "sedentary" },
            { title: "Lightly active", value: "light" },
            { title: "Moderately active", value: "moderate" },
            { title: "Very active", value: "extra" },
            { title: "Extra active", value: "extreme" },
          ],
        },
        { id: "workouts", kind: "checkbox", title: "Adjustments", label: "Workouts today" },
        { id: "hot_climate", kind: "checkbox", title: "", label: "Hot climate" },
        { id: "coffee", kind: "checkbox", title: "", label: "Coffee" },
        { id: "pregnancy", kind: "checkbox", title: "", label: "Pregnancy" },
        { id: "breastfeeding", kind: "checkbox", title: "", label: "Breastfeeding" },
      ]}
    />
  );
}
