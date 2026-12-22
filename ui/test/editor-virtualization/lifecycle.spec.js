import { expect, test } from '@playwright/test';

const row = (page, id) => page.locator(`[data-row-id="${id}"]`);
const nameOf = (id) => `variable-${String(id).padStart(5, '0')}`;
const value = (page, id) =>
	row(page, id).getByLabel(`Value of ${nameOf(id)}`, { exact: true });
const region = (page) => page.getByRole('region', { name: 'Variable rows' });
const state = (page, text) => page.getByText(text, { exact: true });
const filter = (page) => page.getByLabel('Filter variables');
const first = (page) => page.getByRole('button', { name: 'First row' }).click();
const last = (page) => page.getByRole('button', { name: 'Last row' }).click();

for (const editor of ['configuration', 'constants']) {
	test(`${editor} preserves drafts and identity through viewport eviction, filtering and reordering`, async ({
		page,
	}) => {
		await page.goto(`/?size=1000&editor=${editor}`);
		await expect(state(page, '0 dirty')).toBeVisible();
		const a = value(page, 0);
		await a.fill('');
		await region(page).evaluate((element) => {
			element.scrollTop = element.scrollHeight;
		});
		await expect(row(page, 0)).toHaveCount(0);
		await expect(region(page)).toBeFocused();
		await expect(state(page, '1 dirty')).toBeVisible();
		await expect(state(page, '1 invalid')).toBeVisible();
		await page.getByRole('button', { name: 'Return to editor' }).click();
		await expect(a).toBeFocused();
		await expect(a).toHaveValue('');

		await a.fill('Fictional updated note');
		await filter(page).fill('variable-00650');
		await expect(row(page, 0)).toHaveCount(0);
		await expect(row(page, 650)).toBeVisible();
		await filter(page).fill('');
		await page.getByRole('button', { name: 'Reverse order' }).click();
		await last(page);
		await expect(row(page, 0)).toBeFocused();
		await expect(a).toHaveValue('Fictional updated note');
		await expect(state(page, '1 dirty')).toBeVisible();
		await expect(state(page, '0 invalid')).toBeVisible();
		await first(page);
		await expect(row(page, 999)).toBeFocused();
		await expect(row(page, 0)).toHaveCount(0);
		await last(page);
		await expect(a).toHaveValue('Fictional updated note');
	});
}

test('preserves multiline and list edits across a resized row and remount', async ({
	page,
}) => {
	await page.goto('/?size=1000');
	const text = value(page, 1);
	const before = await row(page, 1).evaluate(
		(element) => element.getBoundingClientRect().height,
	);
	await text.fill('Fictional multiline draft\nnext line');
	await text.evaluate((element) => {
		element.style.height = '260px';
	});
	await expect
		.poll(() =>
			row(page, 1).evaluate(
				(element) => element.getBoundingClientRect().height,
			),
		)
		.toBeGreaterThan(before);
	const list = row(page, 6);
	await list
		.getByRole('combobox', { name: `Value of ${nameOf(6)}` })
		.fill('Gamma');
	await list
		.getByRole('combobox', { name: `Value of ${nameOf(6)}` })
		.press('Enter');
	await expect(list).toContainText('Gamma');
	await expect(state(page, '2 dirty')).toBeVisible();
	await last(page);
	await expect(row(page, 1)).toHaveCount(0);
	await first(page);
	await expect(text).toHaveValue('Fictional multiline draft\nnext line');
	await expect(list).toContainText('Gamma');
	await expect(state(page, '2 dirty')).toBeVisible();
});

test('keyboard navigation crosses the window and restores focus without stealing edit keys', async ({
	page,
}) => {
	await page.goto('/?size=10000');
	await first(page);
	await expect(row(page, 0)).toBeFocused();
	await page.keyboard.press('Enter');
	await expect(value(page, 0)).toBeFocused();
	await page.keyboard.press('End');
	await expect(value(page, 0)).toBeFocused();
	await page.keyboard.press('Escape');
	await expect(region(page)).toBeFocused();
	await page.keyboard.press('End');
	await expect(row(page, 9999)).toBeFocused();
	await page.keyboard.press('ArrowUp');
	await expect(row(page, 9998)).toBeFocused();
	await page.keyboard.press('Home');
	await expect(row(page, 0)).toBeFocused();
});

test('excludes password drafts from filtering and remounts their editor masked', async ({
	page,
}) => {
	await page.goto('/?size=1000');
	const password = row(page, 2);
	const draft = 'synthetic-unsaved-virtualization-403';
	await password
		.getByRole('button', { name: `Replace the value of ${nameOf(2)}` })
		.click();
	await value(page, 2).fill(draft);
	await expect(state(page, '1 dirty')).toBeVisible();
	await password.getByRole('button', { name: 'Show value' }).click();
	await expect(value(page, 2)).toHaveAttribute('type', 'text');
	await filter(page).fill(draft);
	await expect(password).toHaveCount(0);
	await expect(page.locator('[data-row-id]')).toHaveCount(0);
	await filter(page).fill(nameOf(2));
	await expect(value(page, 2)).toHaveValue(draft);
	await expect(value(page, 2)).toHaveAttribute('type', 'password');
	await expect(state(page, '1 dirty')).toBeVisible();
	await expect(state(page, '0 pending reveals')).toBeVisible();
});

test('reveals only inside its owning cell and forgets the reveal on remount', async ({
	page,
}) => {
	const messages = [];
	const requested = [];
	page.on('console', (line) => messages.push(line.text()));
	page.on('request', (request) => requested.push(request.url()));
	await page.goto('/?size=1000');
	const password = row(page, 2);
	const synthetic = `fictional-reveal-${nameOf(2)}`;
	await expect(password).toContainText('••••••••');
	await password.getByRole('button', { name: 'Show value' }).click();
	await expect(state(page, '1 pending reveals')).toBeVisible();
	await page.getByRole('button', { name: 'Finish reveal' }).click();
	await expect(password).toContainText(synthetic);
	await expect(page.getByText(synthetic, { exact: true })).toHaveCount(1);
	expect(
		await page.evaluate(
			(sample) =>
				Array.from(document.querySelectorAll('*')).some((element) =>
					Array.from(element.attributes).some((attribute) =>
						attribute.value.includes(sample),
					),
				),
			synthetic,
		),
	).toBe(false);
	await last(page);
	await expect(password).toHaveCount(0);
	await expect(page.getByText(synthetic, { exact: true })).toHaveCount(0);
	await first(page);
	await expect(password).toContainText('••••••••');
	await filter(page).fill(synthetic);
	await expect(password).toHaveCount(0);
	expect(messages.some((line) => line.includes(synthetic))).toBe(false);
	expect(
		requested.some((url) => url.includes(synthetic) || url.includes('/reveal')),
	).toBe(false);
});

test('late reveal success stays with the mounted identity across reorder and removal', async ({
	page,
}) => {
	await page.goto('/?size=1000');
	await row(page, 2).getByRole('button', { name: 'Show value' }).click();
	await expect(state(page, '1 pending reveals')).toBeVisible();
	await page.getByRole('button', { name: 'Reverse order' }).click();
	await first(page);
	await expect(row(page, 2)).toHaveCount(0);
	await last(page);
	await expect(row(page, 2)).toContainText('••••••••');
	await page.getByRole('button', { name: 'Finish reveal' }).click();
	const synthetic = `fictional-reveal-${nameOf(2)}`;
	await expect(page.getByText(synthetic, { exact: true })).toHaveCount(0);
	await expect(row(page, 2)).toContainText('••••••••');

	await row(page, 2).getByRole('button', { name: 'Show value' }).click();
	await expect(state(page, '1 pending reveals')).toBeVisible();
	await page
		.getByRole('button', { name: 'Remove synthetic password row' })
		.click();
	await expect(row(page, 2)).toHaveCount(0);
	await page.getByRole('button', { name: 'Finish reveal' }).click();
	await expect(page.getByText(synthetic, { exact: true })).toHaveCount(0);
	await expect(state(page, '0 dirty')).toBeVisible();
});

test('discards a delayed reveal when the same variable switches saved source', async ({
	page,
}) => {
	await page.goto('/?size=1000');
	const password = row(page, 2);
	await password.getByRole('button', { name: 'Show value' }).click();
	await expect(state(page, '1 pending reveals')).toBeVisible();
	await page
		.getByRole('button', { name: 'Change synthetic password source' })
		.click();
	await page.getByRole('button', { name: 'Finish reveal' }).click();
	await expect(password).toContainText('••••••••');
	await expect(
		password.getByRole('button', { name: 'Show value' }),
	).toBeVisible();
	await expect(
		page.getByText(`fictional-reveal-${nameOf(2)}`, { exact: true }),
	).toHaveCount(0);
});

test('retains the Constants flags across remount and leaves sibling flags alone', async ({
	page,
}) => {
	await page.goto('/?size=1000&editor=constants');
	const forced = row(page, 0).getByRole('switch', {
		name: `Forced: ${nameOf(0)}`,
	});
	const add = row(page, 0).getByRole('switch', {
		name: `Add if missing: ${nameOf(0)}`,
	});
	await forced.check();
	await add.uncheck();
	await last(page);
	await expect(row(page, 0)).toHaveCount(0);
	await first(page);
	await expect(forced).toBeChecked();
	await expect(add).not.toBeChecked();
	await expect(
		row(page, 1).getByRole('switch', { name: `Forced: ${nameOf(1)}` }),
	).not.toBeChecked();
	await expect(state(page, '1 dirty')).toBeVisible();
});

test('ignores a late failure after unmount and still handles current reveal failures', async ({
	page,
}) => {
	await page.goto('/?size=1000');
	await row(page, 2).getByRole('button', { name: 'Show value' }).click();
	await expect(state(page, '1 pending reveals')).toBeVisible();
	await page
		.getByRole('button', { name: 'Remove synthetic password row' })
		.click();
	await page.getByRole('button', { name: 'Fail reveal' }).click();
	await expect(state(page, '1 aborted reveals')).toBeVisible();
	await expect(state(page, '0 pending reveals')).toBeVisible();
	await expect(
		page.getByText(`The saved value of ${nameOf(2)} cannot be decrypted`),
	).toHaveCount(0);
	const sibling = row(page, 3);
	await expect(sibling).toContainText('••••••••');
	await sibling.getByRole('button', { name: 'Show value' }).click();
	await page.getByRole('button', { name: 'Fail reveal' }).click();
	await expect(sibling).toContainText('Cannot be decrypted');
	await expect(
		page.getByText(`The saved value of ${nameOf(3)} cannot be decrypted`),
	).toBeVisible();
	await expect(state(page, '0 dirty')).toBeVisible();
});
