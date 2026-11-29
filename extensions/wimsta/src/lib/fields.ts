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
  example: 70,
  min: 20,
  max: 350,
  required: true,
};
export const height: NumberField = {
  id: "height_cm",
  kind: "number",
  title: "Height",
  measure: "height",
  example: 175,
  min: 100,
  max: 250,
  required: true,
};
export const age: NumberField = {
  id: "age",
  kind: "number",
  title: "Age",
  measure: "plain",
  example: 30,
  min: 18,
  max: 100,
  required: true,
  info: "18–100",
};
export const bodyFat: NumberField = {
  id: "body_fat_pct",
  kind: "number",
  title: "Body fat %",
  measure: "plain",
  example: 20,
  min: 3,
  max: 65,
  info: "If you know it, Katch-McArdle / lean-mass results are added",
};
