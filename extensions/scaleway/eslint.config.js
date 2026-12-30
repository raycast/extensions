import prettierConfig from 'eslint-config-prettier'
import typescriptConfig from '@scaleway/eslint-config-react/typescript'

export default [
  {
    ignores: ['build', 'dist', 'node_modules'],
  },
  ...typescriptConfig,
  prettierConfig,
  {
    files: ['**/*.{ts,tsx}'],
    languageOptions: {
      parserOptions: {
        project: './tsconfig.json',
      },
    },
  },
]
