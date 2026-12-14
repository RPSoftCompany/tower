import { expect, test } from '@playwright/test';
import { loginAsAdmin } from './helpers.js';

// Fields are named by visible labels, never by placeholders, and their help
// and errors are linked with aria-describedby (DESIGN.md, Forms)

const fields = 'input:not([type=hidden]), textarea, [role=combobox]';

/**
 * Problems of the visible fields of the page: placeholders, and descriptions
 * that point to nothing
 */
const problemsOf = (page) =>
	page.evaluate((selector) => {
		const problems = [];
		for (const el of document.querySelectorAll(selector)) {
			if (!el.checkVisibility()) continue;
			const what = `${location.pathname} ${el.outerHTML.slice(0, 120)}`;
			if (el.hasAttribute('placeholder')) {
				problems.push(`placeholder: ${what}`);
			}
			for (const id of (el.getAttribute('aria-describedby') ?? '')
				.split(' ')
				.filter(Boolean)) {
				if (!document.getElementById(id)?.textContent.trim()) {
					problems.push(`describedby ${id} missing or empty: ${what}`);
				}
			}
		}
		return problems;
	}, fields);

test('no field has a placeholder, and every field has a name', async ({
	page,
}) => {
	test.setTimeout(180000);
	await loginAsAdmin(page);

	const problems = [];
	for (const path of [
		'/configuration',
		'/archive',
		'/timeArchive',
		'/bases/Environment',
		'/findVariable',
		'/settings/users',
		'/settings/groups',
		'/settings/permissions',
		'/settings/connections/ldap',
		'/settings/connections/vault',
		'/settings/connections/scp',
		'/settings/connections/aws',
		'/settings/connections/azure',
		'/settings/connections/kubernetes',
		'/settings/models',
		'/settings/promotions',
		'/settings/hooks',
		'/settings/endpointsAndTemplates',
		'/settings/logs',
	]) {
		await page.goto(path);
		await page.waitForLoadState('networkidle');
		problems.push(...(await problemsOf(page)));
		for (const field of await page.locator(fields).all()) {
			if (await field.isVisible()) {
				await expect(
					field,
					`${path}: a field without a name`,
				).toHaveAccessibleName(/\S/);
			}
		}
	}

	expect(problems).toEqual([]);
});

test('the sign-in fields are required, without a marker on each', async ({
	page,
}) => {
	await page.goto('/login');
	for (const name of ['Username', 'Password']) {
		const field = page.getByLabel(name, { exact: true });
		await expect(field).toHaveAttribute('aria-required', 'true');
		await expect(field).toHaveAccessibleName(name);
		const marker = await page
			.locator('.q-field', { has: field })
			.locator('.q-field__label')
			.evaluate((el) => getComputedStyle(el, '::after').content);
		expect(marker).not.toContain('Required');
	}
});

test('examples are help text linked to the field', async ({ page }) => {
	await loginAsAdmin(page);
	await page.goto('/settings/connections/ldap');
	await expect(
		page.getByRole('heading', { name: 'LDAP', exact: true }),
	).toBeVisible();

	const url = page.getByRole('textbox', { name: 'URL', exact: true });
	await expect(url).toHaveAccessibleDescription(
		'The address of the directory. Example: ldap://ldap.example.com:389',
	);
	// Still shown once the field has a value
	await url.fill('ldap://directory.test:389');
	await expect(
		page.getByText('Example: ldap://ldap.example.com:389'),
	).toBeVisible();
});

test('search fields have visible labels', async ({ page }) => {
	await loginAsAdmin(page);
	await page.goto('/settings/users');

	const label = page.locator('label', { hasText: 'Find user' });
	await expect(label).toBeVisible();
	await expect(page.getByRole('textbox', { name: 'Find user' })).toBeVisible();
});

test('rule fields are described by an example', async ({ page }) => {
	await loginAsAdmin(page);
	await page.goto('/bases/Environment');
	await page
		.getByRole('complementary', { name: 'Values of Environment' })
		.getByText('PROD', { exact: true })
		.click();
	await page.getByRole('button', { name: 'Add rule' }).click();

	const rule = page.getByRole('group', { name: /^Rule / }).last();
	await expect(
		rule.getByLabel('Error message', { exact: true }),
	).toHaveAccessibleDescription(/^Example: variables whose name/);
});
