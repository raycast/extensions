export type Region = "us-east-1" | "eu-central-1";

export const REGION_OPTIONS: { value: Region; label: string }[] = [
  { value: "us-east-1", label: "🇺🇸 United States (us-east-1)" },
  { value: "eu-central-1", label: "🇪🇺 Europe (eu-central-1)" },
];

export const DEFAULT_REGION: Region = "us-east-1";

export function isRegion(value: string): value is Region {
  return REGION_OPTIONS.some((option) => option.value === value);
}
