export interface Display {
  number: number;
  id: number;
  uuid: string;
  name: string;
  primary: boolean;
  x: number;
  y: number;
  width: number;
  height: number;
  workX: number;
  workY: number;
  workWidth: number;
  workHeight: number;
  pixelWidth: number;
  pixelHeight: number;
}

// Keep malformed bridge responses in the async loading/error path rather than
// letting a shape mismatch throw while rendering the list.
export function parseDisplays(raw: string): Display[] {
  const data: unknown = JSON.parse(raw);
  if (!Array.isArray(data) || !data.every(isDisplay)) {
    throw new Error("The native helper returned an invalid display list.");
  }
  return data;
}

function isDisplay(value: unknown): value is Display {
  if (typeof value !== "object" || value === null) return false;
  const item = value as Record<string, unknown>;
  return (
    [
      "number",
      "id",
      "x",
      "y",
      "width",
      "height",
      "workX",
      "workY",
      "workWidth",
      "workHeight",
      "pixelWidth",
      "pixelHeight",
    ].every(
      (key) => typeof item[key] === "number" && Number.isFinite(item[key]),
    ) &&
    typeof item.uuid === "string" &&
    typeof item.name === "string" &&
    typeof item.primary === "boolean"
  );
}
