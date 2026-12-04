import eslint from '@eslint/js';
import tseslint from 'typescript-eslint';
import reactHooks from 'eslint-plugin-react-hooks';

export default tseslint.config(
  eslint.configs.recommended,
  ...tseslint.configs.recommended,
  {
    plugins: {
      'react-hooks': reactHooks,
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      '@typescript-eslint/no-explicit-any': 'warn',
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['../server/*', '**/server/*'],
              message: 'Do not import server code into the client application.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['*.mjs'],
    languageOptions: {
      globals: {
        console: 'readonly',
      },
    },
  },
  {
    files: ['public/sw.js'],
    languageOptions: {
      globals: {
        URL: 'readonly',
        Response: 'readonly',
        caches: 'readonly',
        fetch: 'readonly',
        self: 'readonly',
      },
    },
  },
  {
    ignores: [
      '.next/',
      '.next-auth-verify/',
      '.playwright-mcp/',
      '.kombai/tmp/',
      'dist/',
      'node_modules/',
      'src/vendor/html-to-image/',
      'server/',
      'scripts/',
      '.archive/',
      '.vercel/',
      '.qa-socja-local/',
      'tests/',
      'tailwind.config.cjs',
      'postcss.config.cjs',
    ],
  }
);
