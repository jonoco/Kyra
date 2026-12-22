import js from '@eslint/js'
import { defineConfig, globalIgnores } from 'eslint/config'
import globals from 'globals'
import tseslint from 'typescript-eslint'

export default defineConfig(
  globalIgnores(['dist', 'public', '.tmp']),
  js.configs.recommended,
  tseslint.configs.recommended,
  {
    files: ['src/**/*.{js,ts}'],
    languageOptions: {
      globals: { ...globals.browser, Phaser: 'readonly', PIXI: 'readonly', __DEV__: 'readonly', __DEBUG__: 'readonly' },
    },
  },
  {
    // common in the existing code; warnings until tidied up as files are touched
    rules: {
      'prefer-const': 'warn',
      'no-var': 'warn',
      'no-dupe-keys': 'warn',
      '@typescript-eslint/no-unused-vars': 'warn',
      '@typescript-eslint/no-unused-expressions': 'warn',
      '@typescript-eslint/no-explicit-any': 'warn',
    },
  },
  {
    // the Phaser typings are global declarations, so they can only be referenced this way
    files: ['src/globals.d.ts'],
    rules: { '@typescript-eslint/triple-slash-reference': 'off' },
  },
)
