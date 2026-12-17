import type { KnipConfig } from "knip";

const config: KnipConfig = {
  entry: ["src/see-usage.tsx", "src/menubar-ccusage.tsx"],
  project: ["src/**/*.{ts,tsx}"],
};

export default config;
