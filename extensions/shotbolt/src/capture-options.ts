import type { ShotboltRequest } from "./shotbolt";

type CaptureMode = "area" | "window" | "fullscreen" | "previous-area";
export const captureActions = ["copy", "save", "annotate", "pin"] as const;

export function captureRequest(
  mode: CaptureMode,
  action?: string,
): ShotboltRequest {
  const afterCapture = captureActions.find((option) => option === action);
  return [
    `capture-${mode}`,
    afterCapture ? { action: afterCapture } : undefined,
  ];
}
