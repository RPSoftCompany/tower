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
		// Fields have visible labels and help text, not placeholders (see
		// DESIGN.md, Forms). A justified exception is disabled on its line,
		// with the reason.
		files: ['**/*.vue'],
		rules: {
			'vue/no-restricted-static-attribute': [
				'error',
				{
					key: 'placeholder',
					message:
						'Use a visible label, and field-help for instructions or examples.',
				},
			],
			'vue/no-restricted-v-bind': [
				'error',
				{
					argument: 'placeholder',
					message:
						'Use a visible label, and field-help for instructions or examples.',
				},
			],
		},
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
