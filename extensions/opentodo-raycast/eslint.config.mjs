import raycast from "@raycast/eslint-config";
export default [
  { ignores: ["dist/**", "raycast-env.d.ts", "node_modules/**"] },
  ...raycast,
];
