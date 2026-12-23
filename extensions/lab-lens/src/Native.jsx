import React from "react";
import { Detail } from "@raycast/api";
export const safeText = (value) =>
  String(value)
    .replace(/(?:https?:\/\/|www\.)[^\s]+/gi, "[web address omitted]")
    .replace(/[\\`*_{}[\]()<>#+!|~]/g, "\\$&");
export const labDisclaimer =
  "Reference ranges vary by laboratory. Check the original report and use clinical judgement.";
export const calculatorDisclaimer =
  "Check the inputs, units and formula. Calculations cannot replace clinical judgement.";
export function Note({ title, body, source, disclaimer = labDisclaimer }) {
  return (
    <Detail
      navigationTitle={title}
      markdown={[
        "# " + safeText(title),
        safeText(body),
        "---",
        "**Source**  " + safeText(source),
        "*" + disclaimer + "*",
      ].join("\n\n")}
    />
  );
}
