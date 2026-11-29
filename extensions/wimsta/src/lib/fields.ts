import type { Field, NumberField } from "./CalcForm";

export const sex: Field = {
  id: "sex",
  kind: "dropdown",
  title: "Sex",
  default: "female",
  options: [
    { title: "Female", value: "female" },
    { title: "Male", value: "male" },
  ],
};

export const weight: NumberField = {
  id: "weight_kg",
  kind: "number",
  title: "Weight",
  measure: "weight",
  required: true,
};
export const height: NumberField = {
  id: "height_cm",
  kind: "number",
  title: "Height",
  measure: "height",
  required: true,
};
export const age: NumberField = {
  id: "age",
  kind: "number",
  title: "Age",
  measure: "plain",
  required: true,
  info: "18–100",
};
export const bodyFat: NumberField = {
  id: "body_fat_pct",
  kind: "number",
  title: "Body fat %",
  measure: "plain",
  info: "If you know it, Katch-McArdle / lean-mass results are added",
};
