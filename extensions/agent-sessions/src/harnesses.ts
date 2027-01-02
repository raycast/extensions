import manifest from "../assets/harnesses.json";

export type Provider = keyof typeof manifest;

interface Harness {
  label: string;
  sessionUrl?: string;
  resumeCommand?: string;
  coverage?: string;
  settingsHint?: string;
}

export const harnesses: Record<Provider, Harness> = manifest;
export const providers = Object.keys(manifest) as Provider[];
