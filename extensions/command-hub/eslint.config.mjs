import raycastConfig from "@raycast/eslint-config";

export default [
  {
    ignores: ["dist/**", "node_modules/**", "coverage/**", "raycast-env.d.ts"],
  },
  ...raycastConfig,
  {
    files: ["src/**/*.{ts,tsx}", "tests/**/*.ts"],
    rules: {
      "@typescript-eslint/no-unused-vars": [
        "error",
        {
          argsIgnorePattern: "^_",
          caughtErrors: "none",
        },
      ],
    },
  },
];
