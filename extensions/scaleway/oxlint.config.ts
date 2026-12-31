import { base, ignorePatterns, react } from '@scaleway/oxlint-config'
import { defineConfig } from 'oxlint'

export default defineConfig({
  extends: [base, react],
  // `ignorePatterns` already excludes generated files (next-env.d.ts, *.gen.*);
  // raycast-env.d.ts is the Raycast equivalent, generated from the extension manifest.
  ignorePatterns: [...ignorePatterns, 'raycast-env.d.ts'],
  rules: {
    // `typescript/no-misused-promises` (kept on) requires promise-returning action handlers
    // to be invoked in a void context; `void` is the idiomatic operator for that.
    'eslint/no-void': 'off',
  },
  overrides: [
    {
      // Raycast command entry points need this side-effect import to polyfill fetch.
      files: ['src/*.tsx'],
      rules: {
        'import/no-unassigned-import': 'off',
      },
    },
  ],
})
