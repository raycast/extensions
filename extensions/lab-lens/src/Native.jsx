import React from "react";
import { Detail } from "@raycast/api";
export const safeText = (value) =>
  String(value)
    .replace(/(?:https?:\/\/|www\.)[^\s]+/gi, "[web address omitted]")
    .replace(/[\\`*_{}[\]()<>#+!|~]/g, "\\$&");
export const labDisclaimer =
  "Reference ranges vary by laboratory. Check the original report and use clinical judgment.";
export const calculatorDisclaimer =
  "Check the inputs, units and formula. Calculations cannot replace clinical judgment.";
export function Note({ title, body, source, disclaimer = labDisclaimer }) {
  return (
    <Detail
      navigationTitle={title}
      markdown={[
        "# " + safeText(title),
        safeText(body),
        "---",
        "**Source**  " +
          safeText(String(source).replace(/^www\.(?=[a-z0-9.-]+$)/i, "")),
        "*" + disclaimer + "*",
      ].join("\n\n")}
    />
  );
}
