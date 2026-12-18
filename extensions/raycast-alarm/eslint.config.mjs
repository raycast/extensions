import raycast from "@raycast/eslint-config";
export default [
  { ignores: ["assets/alarm-runner.mjs", "raycast-env.d.ts", "dist/**"] },
  ...raycast,
];
