import raycast from "@raycast/eslint-config";

export default [
  ...raycast,
  { ignores: ["src/generated/**", "dist/**", "raycast-env.d.ts"] },
];
