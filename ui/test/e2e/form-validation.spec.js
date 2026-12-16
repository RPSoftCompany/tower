import { expect, test } from '@playwright/test';
import { loginAsAdmin } from './helpers.js';

test('a value with an incomplete rule lists it and leads to it', async ({
	page,
}) => {
	await loginAsAdmin(page);
	await page.goto('/bases/Environment');
	await page
		.getByRole('complementary', { name: 'Values of Environment' })
		.getByRole('button', { name: 'New value' })
		.click();
	await page.getByLabel('Name').fill('RULED');
	await page.getByLabel('Name').press('Enter');
	await expect(page.getByRole('heading', { name: 'RULED' })).toBeVisible();

	await page.getByRole('button', { name: 'Add rule' }).click();
	const summary = page.getByRole('region', { name: 'Validation errors' });
	await expect(summary).toContainText(
		'Rule 1 needs all of its fields filled in.',
	);
	await expect(
		page.getByRole('button', { name: 'Save changes' }),
	).toBeDisabled();

	// Going to the error shows which fields are missing and focuses the first
	await summary.getByRole('button', { name: 'Go to error' }).click();
	const name = page.getByLabel('Variable name', { exact: true });
	await expect(name).toHaveAttribute('aria-invalid', 'true');
	await expect(name).toBeFocused();

	// Errors follow typing, without leaving the field
	await name.fill('port');
	await expect(name).not.toHaveAttribute('aria-invalid', 'true');
	await page.getByLabel('Required value', { exact: true }).fill('^\\d+$');
	await page.getByLabel('Error message', { exact: true }).fill('Numbers only');
	await expect(summary).toBeHidden();
	await expect(
		page.getByRole('button', { name: 'Save changes' }),
	).toBeEnabled();
});

test('a new SCP connection lists every missing field', async ({ page }) => {
	await loginAsAdmin(page);
	await page.goto('/settings/connections/scp');
	await page.getByRole('button', { name: 'Add connection' }).click();

	// Untouched, it is incomplete rather than wrong
	const summary = page.getByRole('region', { name: 'Validation errors' });
	await expect(summary).toBeHidden();
	await expect(
		page.getByText('Complete the required connection details.'),
	).toBeVisible();

	await page.getByLabel('Host').press('Tab');
	await expect(summary).toContainText('3 problems');
	await expect(summary).toContainText("Username can't be empty");
	await expect(summary).toContainText("Host can't be empty");
	await expect(
		page.getByRole('button', { name: 'Save changes' }),
	).toBeDisabled();

	await summary.getByRole('button', { name: 'Next error' }).click();
	await expect(summary).toContainText('1 of 3');
	await summary.getByRole('button', { name: 'Next error' }).click();
	await expect(summary).toContainText('2 of 3');
});
