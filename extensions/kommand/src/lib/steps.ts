import type { ShortcutRow, ShortcutStep } from "./types";

function isStep(value: unknown): value is ShortcutStep {
  if (!value || typeof value !== "object") return false;
  const { modifierFlags, keyCode, mouse } = value as Partial<ShortcutStep>;
  if (!Number.isInteger(modifierFlags)) return false;
  if (mouse == null) return keyCode == null || Number.isInteger(keyCode);
  return (
    keyCode == null &&
    ["left", "middle", "right", "button4", "button5"].includes(mouse.button) &&
    ["click", "doubleClick", "drag"].includes(mouse.action)
  );
}

/**
 * Decode the sequenceData blob (JSON-encoded [ShortcutStep]) with
 * fallback to legacy keyCode/modifierFlags columns.
 *
 * Mirrors the Swift logic in Shortcut.swift → `var steps`.
 */
export function decodeSteps(
  row: Pick<
    ShortcutRow,
    "sequenceData" | "legacyKeyCode" | "legacyModifierFlags"
  >,
): ShortcutStep[] {
  // Primary path: decode JSON from sequenceData
  if (row.sequenceData) {
    try {
      const json =
        typeof row.sequenceData === "string"
          ? row.sequenceData
          : row.sequenceData.toString("utf-8");

      if (json.length > 0) {
        const decoded: unknown = JSON.parse(json);
        if (Array.isArray(decoded) && decoded.length > 0) {
          if (decoded.every(isStep)) return decoded;
          // Never reinterpret a newer mouse action as a legacy key.
          if (
            decoded.some(
              (step) => step && typeof step === "object" && "mouse" in step,
            )
          )
            return [];
        }
      }
    } catch {
      // Fall through to legacy path
    }
  }

  // Fallback: construct from legacy fields
  const hasContent = row.legacyKeyCode !== 0 || row.legacyModifierFlags !== 0;
  if (!hasContent) return [];
  return [
    { keyCode: row.legacyKeyCode, modifierFlags: row.legacyModifierFlags },
  ];
}
