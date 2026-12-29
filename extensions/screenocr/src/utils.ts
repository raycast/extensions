import { getPreferenceValues, showToast, Toast } from "@raycast/api";
import { showFailureToast as showRaycastFailureToast } from "@raycast/utils";
import { CaptureMode, RecognitionOutcome } from "./ocr/types";

export async function recognize(
  mode: CaptureMode,
): Promise<RecognitionOutcome> {
  if (process.platform === "win32") {
    const { recognizeWindows } = await import("./ocr/windows");
    return recognizeWindows(mode);
  }
  return {
    status: "error",
    message: "Windows OCR is only available on Windows",
  };
}

export async function detectBarcode(): Promise<RecognitionOutcome> {
  return {
    status: "error",
    message:
      "Barcode and QR code detection is currently available only on macOS",
  };
}

export const showSuccessToast = async (title: string) => {
  const preference = getPreferenceValues<Preferences>();
  if (preference.showToast)
    await showToast({ style: Toast.Style.Success, title });
};

export const showFailureToast = async (
  error: unknown,
  options?: { title?: string },
) => {
  const preference = getPreferenceValues<Preferences>();
  if (preference.showToast) await showRaycastFailureToast(error, options);
};

export const RECOGNIZING_TOAST_TITLE = "Recognizing…";

export const SLOW_RECOGNITION_MS = 3000;
export const SLOW_RECOGNITION_MESSAGE = "Still recognizing text…";
// Only the accurate model needs preparing.
export const SLOW_ACCURATE_RECOGNITION_MESSAGE =
  "Still recognizing text… macOS may be preparing the text model, which can take up to a minute after an update.";

// Shows progress while work runs, unless disabled here or in preferences.
export const withRecognizingToast = async <T>(
  enabled: boolean,
  work: () => Promise<T>,
): Promise<T> => {
  const preference = getPreferenceValues<Preferences>();
  if (!enabled || !preference.showToast) return work();

  // Progress is best effort: a toast failure must not lose the recognition.
  const toast = await showToast({
    style: Toast.Style.Animated,
    title: RECOGNIZING_TOAST_TITLE,
  }).catch(() => undefined);
  const slowTimer = setTimeout(() => {
    if (!toast) return;
    toast.message =
      preference.ocrMode === "fast"
        ? SLOW_RECOGNITION_MESSAGE
        : SLOW_ACCURATE_RECOGNITION_MESSAGE;
  }, SLOW_RECOGNITION_MS);
  try {
    return await work();
  } finally {
    clearTimeout(slowTimer);
    await toast?.hide().catch(() => undefined);
  }
};
