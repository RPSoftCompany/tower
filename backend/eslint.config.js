const ts = require('@typescript-eslint/eslint-plugin');
const prettier = require('eslint-config-prettier');

module.exports = [
  { ignores: ['dist', 'client', 'node_modules', 'coverage'] },
  ...ts.configs['flat/recommended'],
  prettier,
  {
    rules: {
      // any is needed in some cases
      '@typescript-eslint/no-explicit-any': 'off',
      // Errors that are ignored on purpose
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', caughtErrors: 'none' },
      ],
    },
  },
  {
    files: ['**/*.js'],
    rules: { '@typescript-eslint/no-require-imports': 'off' },
  },
];
