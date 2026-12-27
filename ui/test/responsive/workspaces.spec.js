import { expect, test } from '@playwright/test';
import { loginAsAdmin } from '../e2e/helpers.js';
import { PAGES } from './pages.js';

/*
 * The data-heavy workspaces on a phone: Find variable one panel at a time,
 * Deliveries, Audit and Vault's tokens as cards, Audit's less used filters in
 * a dialog. Behaviour is asserted, with the same data and state as wide.
 */

const SOON = { timeout: 5000 };

test.use({
	viewport: { width: 375, height: 667 },
	isMobile: true,
	hasTouch: true,
});

const open = async (page, name) => {
	const target = PAGES.find((el) => el.name === name);
	await loginAsAdmin(page);
	await target.prepare?.(page);
	await page.goto(target.path);
	await expect(page.getByText(target.ready).first()).toBeVisible(SOON);
	await target.open?.(page);
};

// The box of an element is inside the window's width, and its text not cut,
// once the page has settled (it appears, and dialogs slide in)
const inside = (locator) =>
	expect(async () => {
		const box = await locator.boundingBox();
		const width = await locator.page().evaluate(() => innerWidth);
		expect(box.x).toBeGreaterThanOrEqual(0);
		expect(box.x + box.width).toBeLessThanOrEqual(width + 0.5);
		expect(
			await locator.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
		).toBe(true);
	}).toPass(SOON);

const node = (page, label) =>
	page.locator('.q-tree__node-header').filter({ hasText: label }).first();

test('find variable: a context opens full screen, and Back returns to it as it was', async ({
	page,
}) => {
	await open(page, 'find variable');
	const results = page.getByRole('region', { name: 'Results' });
	await expect(results.getByText('270 matching variables')).toBeVisible();
	// One panel: the hierarchy, without a pane of variables beside it
	await expect(page.locator('.q-splitter')).toHaveCount(0);

	const web = node(page, 'web');
	await web.scrollIntoViewIfNeeded();
	await page.evaluate(() =>
		document.querySelector('.tower-page-scrolls')?.scrollBy(0, 120),
	);
	const scrolled = await page.evaluate(() =>
		Math.round(document.querySelector('.tower-page-scrolls')?.scrollTop ?? 0),
	);
	await web.focus();
	await page.keyboard.press('Enter');

	const sheet = page.getByRole('dialog', { name: 'Matching variables' });
	await expect(sheet).toBeVisible(SOON);
	await expect(
		sheet.getByText(/EU-WEST-1 \/ DEV \/ web/).first(),
	).toBeVisible();
	await expect(sheet.getByText('30 matching variables')).toBeVisible();
	// Each variable a card, every part of it in the window
	const first = sheet.locator('tbody tr').first();
	await inside(first);
	// Labelled (generated text, which screen readers read too)
	await expect(first.locator('td[data-label="Type"]')).toBeVisible();
	await expect(first.locator('td[data-label="Value"]')).toBeVisible();
	const link = first.getByRole('link');
	expect((await link.boundingBox()).height).toBeGreaterThanOrEqual(24);

	await sheet.getByRole('button', { name: 'Back to results' }).click();
	await expect(sheet).toBeHidden(SOON);
	// The context chosen, its focus and the place on the page are kept
	await expect(web).toBeFocused();
	await expect(web).toHaveClass(/q-tree__node--selected/);
	expect(
		await page.evaluate(() =>
			Math.round(document.querySelector('.tower-page-scrolls')?.scrollTop ?? 0),
		),
	).toBeCloseTo(scrolled, -1);

	// The one chosen already opens again
	await web.click();
	await expect(sheet).toBeVisible(SOON);
	await page.keyboard.press('Escape');
	await expect(sheet).toBeHidden(SOON);
});

test('find variable: the table is cards, sorted from Sort by, in pages', async ({
	page,
}) => {
	await open(page, 'find variable');
	await page.getByText('Table', { exact: true }).click();
	const cards = page.locator('.tower-find__flat tbody tr');
	await expect(cards.first()).toBeVisible();
	await inside(cards.first());
	await expect(cards).toHaveCount(50);
	await expect(page.getByText('Page 1 of 6')).toBeVisible();

	const firstName = () => cards.first().locator('th').innerText();
	const firstCard = () => cards.first().innerText();
	const before = await firstCard();
	await page
		.getByRole('button', { name: /^Sort descending, now ascending$/ })
		.click();
	await expect.poll(firstCard).not.toBe(before);
	await page.getByRole('combobox', { name: 'Sort by' }).click();
	await page.getByRole('option', { name: 'Variable' }).click();
	await expect.poll(firstName).toBe('service.module0.setting00');

	await page.getByRole('button', { name: 'Next' }).click();
	await expect(page.getByText('Page 2 of 6')).toBeVisible();
});

test('deliveries: each delivery is a card with every field, its error whole', async ({
	page,
}) => {
	await open(page, 'deliveries');
	const cards = page.locator('.tower-deliveries-table tbody tr');
	await expect(cards).toHaveCount(2);
	for (const card of await cards.all()) {
		await inside(card);
		for (const label of [
			'Time',
			'Configuration',
			'Version',
			'Destination',
			'Outcome',
			'Started by',
		]) {
			await expect(card.locator(`td[data-label="${label}"]`)).toBeVisible();
		}
	}
	const error = page.getByText(
		'The private key of the connection cannot be read',
	);
	await expect(error).toBeVisible();
	await inside(error);
	// The headings stay for screen readers: it is still a table
	await expect(
		page.getByRole('columnheader', { name: 'Destination' }),
	).toHaveCount(1);
});

test('audit: less used filters are in a dialog, counted, kept in the URL', async ({
	page,
}) => {
	await open(page, 'audit');
	// The search, the time and the quick filters stay in view
	await expect(page.getByLabel('Search audit events')).toBeVisible();
	await expect(
		page.getByRole('combobox', { name: 'Time range' }),
	).toBeVisible();
	await expect(page.getByText('Exclude GET')).toBeVisible();
	await expect(page.getByRole('combobox', { name: 'Outcome' })).toHaveCount(0);

	const more = page.getByRole('button', { name: /^More filters/ });
	await expect(more).toHaveAccessibleName('More filters, none set');
	await more.focus();
	await page.keyboard.press('Enter');
	const dialog = page.getByRole('dialog', { name: 'Filters' });
	await expect(dialog).toBeVisible(SOON);
	for (const name of [
		'User',
		'Entity',
		'Method',
		'Outcome',
		'HTTP status code',
	]) {
		await expect(dialog.getByRole('combobox', { name })).toBeVisible();
	}
	await dialog.getByRole('combobox', { name: 'Outcome' }).click();
	await page.getByRole('option', { name: 'Failed' }).click();
	await expect(page).toHaveURL(/outcome=failure/);
	await expect(dialog.getByText('1 filter set')).toBeVisible();
	await dialog.getByRole('button', { name: 'Done' }).click();
	await expect(dialog).toBeHidden(SOON);
	await expect(more).toBeFocused();
	await expect(more).toHaveAccessibleName('More filters, 1 filter set');

	// Reset clears it, as wide
	await page.getByRole('button', { name: 'Reset filters' }).click();
	await expect(page).not.toHaveURL(/outcome=/);
	await expect(more).toHaveAccessibleName('More filters, none set');
});

test('audit: the events are cards, sorted from Sort by, opened in the inspector', async ({
	page,
}) => {
	await open(page, 'audit');
	const cards = page.locator('.tower-audit-table tbody tr');
	await expect(cards.first()).toBeVisible();
	await inside(cards.first());

	await page.getByRole('combobox', { name: 'Sort by' }).click();
	await page.getByRole('option', { name: 'User' }).click();
	await expect(page).toHaveURL(/sort=user/);
	await page
		.getByRole('button', { name: /^Sort descending, now ascending$/ })
		.click();
	await expect(page).toHaveURL(/order=desc/);

	const details = cards.first().getByRole('button', { name: /^Details of / });
	expect((await details.boundingBox()).height).toBeGreaterThanOrEqual(44);
	await details.click();
	await expect(page.getByRole('dialog', { name: 'Audit event' })).toBeVisible(
		SOON,
	);
});

test('Vault: each token is a card, replaced and limited in it', async ({
	page,
}) => {
	await open(page, 'Vault');
	const cards = page.locator('.tower-stack-table tbody tr');
	await expect(cards).toHaveCount(2);
	await inside(cards.first());
	expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
		375,
	);
	// The token stays masked
	await expect(cards.first().getByLabel('Token configured')).toHaveText(
		'••••••••',
	);

	const replace = page.getByRole('button', {
		name: 'Replace the Vault token for Application: web',
	});
	expect((await replace.boundingBox()).height).toBeGreaterThanOrEqual(44);
	await replace.click();
	const field = page.getByRole('textbox', {
		name: 'New Vault token for Application: web',
	});
	await expect(field).toBeVisible();
	await inside(page.locator('.tower-token-replace').first());
	await field.press('Escape');
	await expect(field).toBeHidden();

	await page
		.getByRole('button', { name: 'Remove Vault token for Application: web' })
		.click();
	await expect(
		page.getByRole('button', {
			name: 'Keep the Vault token for Application: web',
		}),
	).toBeVisible();
});
