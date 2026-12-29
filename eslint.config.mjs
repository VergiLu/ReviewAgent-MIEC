import js from '@eslint/js';
import eslintConfigPrettier from 'eslint-config-prettier';
import globals from 'globals';
import tseslint from 'typescript-eslint';

const LINT_TARGET_FILES = [
  'shared/contracts/**/*.ts',
  'server/src/**/*.ts',
  'server/tests/**/*.ts',
  'app/app/**/*.{ts,tsx}',
  'app/src/**/*.{ts,tsx}',
  'app/tests/**/*.ts',
];

export default tseslint.config(
  {
    ignores: [
      '**/node_modules/**',
      '**/dist/**',
      '**/.expo/**',
      '**/coverage/**',
      '**/*.pdf',
      '**/*.md',
      '**/babel.config.js',
      '**/metro.config.js',
      'app/app.json',
    ],
  },
  {
    files: LINT_TARGET_FILES,
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'module',
    },
    rules: {
      '@typescript-eslint/no-unused-vars': [
        'error',
        {
          argsIgnorePattern: '^_',
          varsIgnorePattern: '^_',
          caughtErrorsIgnorePattern: '^_',
        },
      ],
    },
  },
  {
    files: ['shared/contracts/**/*.ts', 'server/src/**/*.ts'],
    languageOptions: {
      globals: {
        ...globals.es2022,
        ...globals.node,
      },
    },
  },
  {
    files: ['server/tests/**/*.ts'],
    languageOptions: {
      globals: {
        ...globals.es2022,
        ...globals.node,
        ...globals.jest,
      },
    },
  },
  {
    files: ['app/app/**/*.{ts,tsx}', 'app/src/**/*.{ts,tsx}'],
    languageOptions: {
      globals: {
        ...globals.es2022,
        ...globals.browser,
        process: 'readonly',
      },
    },
  },
  eslintConfigPrettier,
);
