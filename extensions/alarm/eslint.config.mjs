import raycast from "@raycast/eslint-config";
export default [
  { ignores: ["swift/**", "raycast-env.d.ts", "dist/**"] },
  ...raycast,
];
