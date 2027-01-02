import { defineConfig } from "vite-plus";

export default defineConfig({
  test: {
    include: ["test/**/*.test.ts"],
  },
  lint: {
    plugins: ["typescript", "react", "import", "unicorn", "oxc"],
    jsPlugins: ["@raycast/eslint-plugin"],
    categories: { correctness: "error", suspicious: "error" },
    rules: {
      "react/react-in-jsx-scope": "off",
      "react/rules-of-hooks": "error",
      "@raycast/prefer-title-case": "error",
      "@raycast/prefer-ellipsis": "error",
      "@raycast/prefer-common-shortcut": "error",
      "@raycast/no-reserved-shortcut": "error",
      "@raycast/no-ambiguous-platform-shortcut": "error",
    },
    options: { typeAware: true, typeCheck: true },
    ignorePatterns: ["dist/**", ".store/**", "raycast-env.d.ts"],
  },
  fmt: {
    printWidth: 120,
    ignorePatterns: ["dist/**", ".store/**", "raycast-env.d.ts", "pnpm-lock.yaml", "package-lock.json"],
  },
});
