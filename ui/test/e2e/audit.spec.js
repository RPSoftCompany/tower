import { expect, test } from '@playwright/test';
import { api, getAdminToken, loginAsAdmin } from './helpers.js';

// Events of this run: DELETE of promotions that do not exist, by a unique id
const RUN = `${Date.now().toString(16)}`.padStart(12, '0');
const idOf = (n) => `${RUN}${`${n}`.padStart(12, '0')}`;
const EVENTS = 12;

test.beforeAll(async () => {
	const token = await getAdminToken();

	for (let n = 0; n < EVENTS; n++) {
		await api('DELETE', `/promotions/${idOf(n)}`, null, token);
	}
	// A failed one
	await fetch(`http://localhost:3140/promotions/${idOf(99)}`, {
		method: 'DELETE',
	});
	// Audits are written after the response
	await new Promise((resolve) => setTimeout(resolve, 500));
});

const table = (page) => page.getByRole('table', { name: /Audit events/ });
const rows = (page) => table(page).locator('tbody tr');
const field = (page, name) => page.getByRole('combobox', { name, exact: true });
// What a filter shows
const shown = (page, name) =>
	page.locator('.tower-filter-select').filter({ has: field(page, name) });

const choose = async (page, name, option) => {
	await field(page, name).click();
	await page.getByRole('option', { name: option, exact: true }).click();
};

test('shows the newest events of the last 7 days, with labels', async ({
	page,
}) => {
	await loginAsAdmin(page);
	await page.goto('/settings/logs');

	await expect(page.getByRole('heading', { name: 'Audit log' })).toBeVisible();
	for (const label of [
		'Search audit events',
		'Time range',
		'User',
		'Entity',
		'Method',
		'Outcome',
		'HTTP status code',
	]) {
		await expect(
			page.locator('label', { hasText: label }).first(),
		).toBeVisible();
	}
	await expect(shown(page, 'Time range')).toContainText('Last 7 days');
	await expect(
		table(page).getByRole('columnheader', { name: /Timestamp/ }),
	).toHaveAttribute('aria-sort', 'descending');
	await expect(page.getByText(/^Times in /)).toBeVisible();
	await expect(rows(page).first()).toBeVisible();

	const times = await rows(page)
		.locator('.tower-audit-table__time')
		.allTextContents();
	expect(times.length).toBeGreaterThan(1);
	expect(times.every((el) => /\d\d:\d\d:\d\d[.,]\d{3}/.test(el))).toBe(true);
});

test('searches all events on the server and pages them', async ({ page }) => {
	await loginAsAdmin(page);
	await page.goto('/settings/logs?rows=10');

	await page.getByRole('textbox', { name: 'Search audit events' }).fill(RUN);
	await expect(page).toHaveURL(new RegExp(`q=${RUN}`));
	await expect(
		page.getByText(`${EVENTS + 1} events`, { exact: true }),
	).toBeVisible();
	await expect(rows(page)).toHaveCount(10);
	await expect(
		page.getByText(`Showing 1–10 of ${EVENTS + 1} events`),
	).toBeVisible();

	// Newest first: the failed request was the last one
	await expect(rows(page).first()).toContainText(`/promotions/${idOf(99)}`);
	await expect(rows(page).first()).toContainText('401 Unauthorized');
	await expect(rows(page).first()).toContainText('No user');
	await expect(rows(page).nth(1)).toContainText('DELETE');
	await expect(rows(page).nth(1)).toContainText('Promotions');

	await page.getByRole('button', { name: 'Next page' }).click();
	await expect(page).toHaveURL(/page=2/);
	await expect(rows(page)).toHaveCount(EVENTS + 1 - 10);
	await expect(page.getByText('Page 2 of 2')).toBeVisible();

	// Back returns to the first page
	await page.goBack();
	await expect(rows(page)).toHaveCount(10);
});

test('quick filters and the method and outcome are one state', async ({
	page,
}) => {
	await loginAsAdmin(page);
	await page.goto(`/settings/logs?q=${RUN}`);
	const quick = page.getByRole('radiogroup', { name: 'Quick filters' });

	await expect(
		quick.getByRole('radio', { name: 'All requests' }),
	).toBeChecked();

	await quick.getByText('Failed requests').click();
	await expect(page).toHaveURL(/outcome=failure/);
	await expect(shown(page, 'Outcome')).toContainText('Failed');
	await expect(page.getByText('1 event', { exact: true })).toBeVisible();

	await quick.getByText('Exclude GET').click();
	await expect(page).toHaveURL(/notMethod=GET/);
	await expect(page).not.toHaveURL(/outcome=/);
	await expect(shown(page, 'Method')).toContainText('All except GET');
	await expect(
		page.getByText(`${EVENTS + 1} events`, { exact: true }),
	).toBeVisible();

	// Setting the method otherwise: no quick filter applies
	await choose(page, 'Method', 'DELETE');
	await expect(page).toHaveURL(/method=DELETE/);
	for (const name of ['All requests', 'Exclude GET', 'Failed requests']) {
		await expect(quick.getByRole('radio', { name })).not.toBeChecked();
	}

	// Back restores the filters, and what they show
	await page.goBack();
	await expect(quick.getByRole('radio', { name: 'Exclude GET' })).toBeChecked();
	await page.goBack();
	await expect(
		quick.getByRole('radio', { name: 'Failed requests' }),
	).toBeChecked();
});

test('filters by user, entity and status code', async ({ page }) => {
	await loginAsAdmin(page);
	await page.goto(`/settings/logs?q=${RUN}`);

	await choose(page, 'User', 'No user (anonymous requests)');
	await expect(page.getByText('1 event', { exact: true })).toBeVisible();
	await choose(page, 'User', 'All users');

	await choose(page, 'HTTP status code', 'Any 2xx');
	await expect(page).toHaveURL(/status=2xx/);
	await expect(
		page.getByText(`${EVENTS} events`, { exact: true }),
	).toBeVisible();

	await choose(page, 'Entity', 'Promotions');
	await expect(page).toHaveURL(/entity=promotions/);
	await expect(
		page.getByText(`${EVENTS} events`, { exact: true }),
	).toBeVisible();

	await page.getByRole('button', { name: 'Reset filters' }).click();
	await expect(page).toHaveURL(/\/settings\/logs$/);
	await expect(
		page.getByRole('textbox', { name: 'Search audit events' }),
	).toHaveValue('');
	await expect(shown(page, 'Time range')).toContainText('Last 7 days');
});

test('sorts by a column, and says so', async ({ page }) => {
	await loginAsAdmin(page);
	await page.goto(`/settings/logs?q=${RUN}`);
	const user = table(page).getByRole('columnheader', { name: /User/ });

	await user.getByRole('button').click();
	await expect(page).toHaveURL(/sort=user/);
	await expect(user).toHaveAttribute('aria-sort', 'ascending');
	await expect(
		table(page).getByRole('columnheader', { name: /Timestamp/ }),
	).toHaveAttribute('aria-sort', 'none');
	await user.getByRole('button').click();
	await expect(user).toHaveAttribute('aria-sort', 'descending');
	await expect(page).toHaveURL(/order=desc/);
});

test('opens a link with values it does not know without them', async ({
	page,
}) => {
	await loginAsAdmin(page);
	await page.goto(
		`/settings/logs?q=${RUN}&outcome=maybe&sort=body&rows=7&status=-1&range=forever`,
	);

	await expect(page).toHaveURL(new RegExp(`/settings/logs\\?q=${RUN}$`));
	await expect(
		page.getByText(`${EVENTS + 1} events`, { exact: true }),
	).toBeVisible();
});

test('says why nothing is shown, and what can be done', async ({ page }) => {
	await loginAsAdmin(page);
	await page.goto('/settings/logs?q=nothing-is-recorded-like-this');

	await expect(
		page.getByText('No audit events match the current filters'),
	).toBeVisible();
	await page.getByRole('button', { name: 'Show all history' }).click();
	await expect(page).toHaveURL(/range=all/);
	await expect(shown(page, 'Time range')).toContainText(
		'All available history',
	);
	await expect(
		page.getByText('No audit events match the current filters'),
	).toBeVisible();
	await expect(
		page.getByRole('button', { name: 'Show all history' }),
	).toHaveCount(0);
});

test('a failed request keeps the filters and can be tried again', async ({
	page,
}) => {
	await loginAsAdmin(page);
	let fail = true;
	await page.route(
		(url) => url.pathname.endsWith('/audits/events'),
		(route) =>
			fail ? route.fulfill({ status: 500, body: '{}' }) : route.continue(),
	);
	await page.goto(`/settings/logs?q=${RUN}`);

	await expect(
		page.getByText('Audit events could not be loaded'),
	).toBeVisible();
	await expect(page.getByText('No audit events')).toHaveCount(0);
	await expect(
		page.getByRole('textbox', { name: 'Search audit events' }),
	).toHaveValue(RUN);

	fail = false;
	await page.getByRole('button', { name: 'Try again' }).click();
	await expect(
		page.getByText(`${EVENTS + 1} events`, { exact: true }),
	).toBeVisible();
});

test('never shows the answer of an older request', async ({ page }) => {
	await loginAsAdmin(page);
	await page.goto(`/settings/logs?q=${RUN}`);
	await expect(
		page.getByText(`${EVENTS + 1} events`, { exact: true }),
	).toBeVisible();

	// The answer for Failed requests comes late
	let release;
	const released = new Promise((resolve) => (release = resolve));
	await page.route(
		(url) =>
			url.pathname.endsWith('/audits/events') &&
			url.searchParams.get('outcome') === 'failure',
		async (route) => {
			await released;
			await route.continue().catch(() => {});
		},
	);

	const quick = page.getByRole('radiogroup', { name: 'Quick filters' });
	await quick.getByText('Failed requests').click();
	await quick.getByText('Exclude GET').click();
	await expect(
		page.getByText(`${EVENTS + 1} events`, { exact: true }),
	).toBeVisible();
	release();
	await page.waitForTimeout(800);
	await expect(
		page.getByText(`${EVENTS + 1} events`, { exact: true }),
	).toBeVisible();
	await expect(rows(page)).toHaveCount(EVENTS + 1);
});
