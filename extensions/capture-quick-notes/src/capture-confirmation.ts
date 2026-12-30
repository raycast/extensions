import { getCapture } from "./capture-cli";

export async function captureConfirmation(id: string, message: string) {
  const capture = await getCapture(id);
  return {
    message,
    info: [
      {
        name: "Capture",
        value:
          capture.content ||
          capture.urls[0] ||
          capture.phoneNumbers?.[0] ||
          "Untitled Capture",
      },
    ],
  };
}
