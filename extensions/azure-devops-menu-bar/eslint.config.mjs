import raycast from "@raycast/eslint-config";

export default [
  { ignores: ["node_modules/**", "dist/**", "raycast-env.d.ts"] },
  ...raycast,
  {
    files: ["src/**/*.{ts,tsx}"],
    rules: {
      "no-console": "error",
    },
  },
];
