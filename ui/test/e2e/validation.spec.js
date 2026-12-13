import { expect, test } from '@playwright/test';
import { api, getAdminToken, loginAsAdmin } from './helpers.js';

/**
 * A configuration whose variables named "...port" must be numbers
 */
const setUp = async (name, variables) => {
	const token = await getAdminToken();
	await api(
		'POST',
		'/configurationModels',
		{
			base: 'Environment',
			name,
			rules: [
				{
					_id: 'port-rule',
					targetType: 'name',
					targetValue: 'port$',
					targetRegEx: true,
					conditionType: 'value',
					conditionValue: '^\\d+$',
					conditionRegEx: true,
					error: 'Ports must be numbers',
				},
			],
			restrictions: [],
			options: { hasRestrictions: false, forceComment: false },
		},
		token,
	);
	await api(
		'POST',
		'/configurations',
		{
			Environment: name,
			basedOnVersion: 0,
			variables: variables.map(([n, value]) => ({
				name: n,
				type: 'string',
				value,
			})),
		},
		token,
	);
};

const makeInvalid = async (field) => {
	await field.fill('http');
	await field.press('Tab');
};

test('shows validation errors in place and blocks saving until fixed', async ({
	page,
}) => {
	await setUp('RULES', [['port', '8080']]);
	await loginAsAdmin(page);
	await page.goto('/configuration/RULES');
	const value = page.getByLabel('Value of port');
	await expect(value).toHaveValue('8080');

	// The error appears while typing, without leaving the field
	await value.fill('http');
	await expect(page.getByText('Ports must be numbers')).toBeVisible();
	await expect(value).toBeFocused();
	await expect(value).toHaveAttribute('aria-invalid', 'true');
	await expect(value).toHaveAccessibleDescription(/Ports must be numbers/);

	const summary = page.getByRole('region', { name: 'Validation errors' });
	await expect(summary).toContainText('1 validation error');
	const save = page.getByRole('button', { name: 'Save changes' });
	await expect(save).toBeDisabled();

	// Fixing it keeps the change unsaved, and saving works again
	await value.fill('9090');
	await value.press('Tab');
	await expect(summary).toBeHidden();
	await expect(page.getByText('1 unsaved change')).toBeVisible();
	await expect(save).toBeEnabled();
	await save.click();
	await expect(page.getByText('Version #2')).toBeVisible();
});

test('undoing an invalid change restores the saved, valid value', async ({
	page,
}) => {
	await setUp('RULES_UNDO', [['port', '8080']]);
	await loginAsAdmin(page);
	await page.goto('/configuration/RULES_UNDO');
	const value = page.getByLabel('Value of port');
	await makeInvalid(value);
	await expect(page.getByText('Ports must be numbers')).toBeVisible();

	await page.getByRole('button', { name: 'Undo changes' }).click();
	await expect(value).toHaveValue('8080');
	await expect(page.getByText('Ports must be numbers')).toBeHidden();
	await expect(
		page.getByRole('region', { name: 'Validation errors' }),
	).toBeHidden();
});

test('moves between errors, even ones hidden by the filter', async ({
	page,
}) => {
	await setUp('RULES_NAV', [
		['admin.port', '9000'],
		['name', 'billing'],
		['port', '8080'],
	]);
	await loginAsAdmin(page);
	await page.goto('/configuration/RULES_NAV');
	await makeInvalid(page.getByLabel('Value of admin.port'));
	await makeInvalid(page.getByLabel('Value of port'));

	const summary = page.getByRole('region', { name: 'Validation errors' });
	await expect(summary).toContainText('2 validation errors');

	// The filter hides both errors; moving to one shows it again
	await page.getByLabel('Filter variables').fill('name');
	await expect(page.getByLabel('Value of port')).toBeHidden();
	await summary.getByRole('button', { name: 'Next error' }).click();
	await expect(page.getByLabel('Value of port')).toBeFocused();
	await expect(summary).toContainText('Selected error: port');

	await summary.getByRole('button', { name: 'Next error' }).click();
	await expect(page.getByLabel('Value of admin.port')).toBeFocused();

	// Only the invalid variables
	await summary.getByText('Show only invalid variables').click();
	await expect(page.getByLabel('Value of name')).toBeHidden();
	await expect(page.getByLabel('Value of port')).toBeVisible();
});

test('asks before leaving with invalid, unsaved changes', async ({ page }) => {
	await setUp('RULES_LEAVE', [['port', '8080']]);
	await loginAsAdmin(page);
	await page.goto('/configuration/RULES_LEAVE');
	await makeInvalid(page.getByLabel('Value of port'));

	await page.getByText('Settings', { exact: true }).click();
	const dialog = page.getByRole('dialog');
	await expect(dialog).toContainText('Unsaved changes');
	await dialog.getByRole('button', { name: 'Keep editing' }).click();
	await expect(page.getByLabel('Value of port')).toHaveValue('http');
});
