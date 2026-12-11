import ts from '@typescript-eslint/eslint-plugin';
import tsParser from '@typescript-eslint/parser';
import prettier from 'eslint-config-prettier';
import vue from 'eslint-plugin-vue';

export default [
	{ ignores: ['dist', '.quasar', 'public', 'node_modules'] },
	...ts.configs['flat/recommended'],
	...vue.configs['flat/essential'],
	{
		files: ['**/*.vue'],
		languageOptions: { parserOptions: { parser: tsParser } },
	},
	prettier,
	{
		files: ['**/*.cjs'],
		rules: { '@typescript-eslint/no-require-imports': 'off' },
	},
	{
		rules: {
			// any is needed in some cases
			'@typescript-eslint/no-explicit-any': 'off',
			// Errors that are ignored on purpose
			'@typescript-eslint/no-unused-vars': ['error', { caughtErrors: 'none' }],
		},
	},
];
