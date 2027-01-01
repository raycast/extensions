import raycast from "@raycast/eslint-config";

export default [
  { ignores: ["dist/**", "raycast-env.d.ts", "swift/**", "assets/**", ".raycast-build-*/**"] },
  ...raycast,
];
