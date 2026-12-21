import { expect, test } from '@playwright/test';
import { login, loginAsAdmin } from '../e2e/helpers.js';
import { PAGES } from './pages.js';

/*
 * Phase 6 checks of the data-heavy workspaces on a phone and a tablet: what
 * assistive technology is given, the keyboard, both themes, and that the
 * narrow layouts show and request nothing more than the wide ones.
 *
 * Roles are read by Playwright from the DOM and ARIA. In Chromium they match
 * its accessibility tree; WebKit's tree cannot be read from here, and relies
 * on the explicit roles these tables carry when their rows are cards.
 */

const SOON = { timeout: 5000 };
const PHONE = { width: 375, height: 667 };
const TABLET = { width: 768, height: 1024 };

test.use({ isMobile: true, hasTouch: true, viewport: PHONE });

const open = async (page, name) => {
	const target = PAGES.find((el) => el.name === name);
	await loginAsAdmin(page);
	await target.prepare?.(page);
	await page.goto(target.path);
	await expect(page.getByText(target.ready).first()).toBeVisible(SOON);
	await target.open?.(page);
};

const node = (page, label) =>
	page.locator('.q-tree__node-header').filter({ hasText: label }).first();

const openContext = async (page, label = 'web') => {
	await node(page, label).focus();
	await page.keyboard.press('Enter');
	const sheet = page.getByRole('dialog', { name: 'Matching variables' });
	await expect(sheet).toBeVisible(SOON);
	return sheet;
};

/*
 * A table whose rows are cards: named column headings, every row with one
 * cell (or row heading) per column, and nothing in the hidden headings that
 * the keyboard could reach.
 */
const expectTable = async (table, headings) => {
	await expect(table).toBeVisible();
	const columns = table.getByRole('columnheader');
	await expect(columns).toHaveCount(headings.length);
	for (const [index, heading] of headings.entries()) {
		await expect(columns.nth(index)).toHaveAccessibleName(heading);
	}
	const rows = table.getByRole('rowgroup').last().getByRole('row');
	const count = Math.min(await rows.count(), 5);
	expect(count).toBeGreaterThan(0);
	for (let index = 0; index < count; index++) {
		const row = rows.nth(index);
		const cells =
			(await row.getByRole('cell').count()) +
			(await row.getByRole('rowheader').count());
		expect(cells).toBe(headings.length);
	}
	await expect(
		table.locator('thead').locator('button, a, input, [tabindex]'),
	).toHaveCount(0);
};

// Whichever element has the focus shows it: an outline or a ring
const expectFocusShown = async (locator) => {
	await expect(locator).toBeFocused();
	const shown = await locator.evaluate((el) => {
		const own = getComputedStyle(el);
		const ring = (style) =>
			(style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) > 0) ||
			style.boxShadow !== 'none';
		// Quasar draws the ring of a button in its focus helper
		const helper = el.querySelector('.q-focus-helper');
		const after = helper && getComputedStyle(helper);
		return (
			ring(own) ||
			(after && (parseFloat(after.opacity) > 0 || ring(after))) ||
			ring(getComputedStyle(el, '::after'))
		);
	});
	expect(shown).toBe(true);
};

test.describe('assistive technology', () => {
	test('Vault: token cards keep their headings and cells', async ({ page }) => {
		await open(page, 'Vault');
		await expectTable(page.getByRole('table', { name: 'Token assignments' }), [
			'Base',
			'Value',
			'Token',
			'Allowed secret paths',
			'Actions',
		]);
	});

	test('deliveries: cards keep their headings and cells', async ({ page }) => {
		await open(page, 'deliveries');
		await expectTable(page.getByRole('table', { name: 'Deliveries' }), [
			'Time',
			'Configuration',
			'Version',
			'Destination',
			'Outcome',
			'Started by',
		]);
	});

	test('audit: event cards keep their headings and cells', async ({ page }) => {
		await open(page, 'audit');
		await expectTable(
			page.getByRole('table', { name: /^Audit events, times in/ }),
			['Timestamp', 'User', 'Method', 'Resource', 'Outcome', 'Details'],
		);
	});

	test('find variable: table and details cards keep their headings', async ({
		page,
	}) => {
		await open(page, 'find variable');
		await page.getByText('Table', { exact: true }).click();
		await expectTable(page.getByRole('table', { name: 'Matching variables' }), [
			'Variable',
			'Context',
			'Type',
			'Value',
			'Open',
		]);
		await page.getByText('Hierarchy', { exact: true }).click();
		const sheet = await openContext(page);
		await expectTable(
			sheet.getByRole('table', { name: /^Matching variables of / }).first(),
			['Name', 'Type', 'Value'],
		);
	});
});

test.describe('keyboard', () => {
	test('find variable: Escape closes the details where they were opened', async ({
		page,
	}) => {
		await open(page, 'find variable');
		await node(page, 'web').scrollIntoViewIfNeeded();
		const top = () =>
			page.evaluate(() =>
				Math.round(
					document.querySelector('.tower-page-scrolls')?.scrollTop ?? 0,
				),
			);
		const before = await top();
		const sheet = await openContext(page);
		const back = sheet.getByRole('button', { name: 'Back to results' });
		// The focus moves into the details
		await expect
			.poll(() => sheet.evaluate((el) => el.contains(document.activeElement)))
			.toBe(true);
		await page.keyboard.press('Escape');
		await expect(sheet).toBeHidden(SOON);
		await expect(node(page, 'web')).toBeFocused(SOON);
		expect(await top()).toBe(before);
		// Enter opens the context chosen already; Back by the keyboard closes
		// it. (Space expands or collapses a node, as wide.)
		await page.keyboard.press('Enter');
		await expect(sheet).toBeVisible(SOON);
		await back.focus();
		await page.keyboard.press('Enter');
		await expect(sheet).toBeHidden(SOON);
		await expect(node(page, 'web')).toBeFocused(SOON);
	});

	test('audit: More filters closes by Escape and by its button', async ({
		page,
	}) => {
		await open(page, 'audit');
		const more = page.getByRole('button', { name: /^More filters/ });
		const dialog = page.getByRole('dialog', { name: 'Filters' });
		await more.focus();
		await expectFocusShown(more);
		await page.keyboard.press('Enter');
		await expect(dialog).toBeVisible(SOON);
		await page.keyboard.press('Escape');
		await expect(dialog).toBeHidden(SOON);
		await expect(more).toBeFocused(SOON);

		await page.keyboard.press('Enter');
		await expect(dialog).toBeVisible(SOON);
		await dialog.getByRole('button', { name: 'Close filters' }).focus();
		await page.keyboard.press('Enter');
		await expect(dialog).toBeHidden(SOON);
		await expect(more).toBeFocused(SOON);
	});

	test('audit: the inspector closes back to the card it came from', async ({
		page,
	}) => {
		await open(page, 'audit');
		const details = page
			.locator('.tower-audit-table tbody tr')
			.nth(2)
			.getByRole('button', { name: /^Details of / });
		await details.focus();
		await expectFocusShown(details);
		await page.keyboard.press('Enter');
		const inspector = page.getByRole('dialog', { name: 'Audit event' });
		await expect(inspector).toBeVisible(SOON);
		await page.keyboard.press('Escape');
		await expect(inspector).toBeHidden(SOON);
		await expect(details).toBeFocused(SOON);

		await page.keyboard.press('Enter');
		await expect(inspector).toBeVisible(SOON);
		await inspector.getByRole('button', { name: 'Close audit event' }).click();
		await expect(inspector).toBeHidden(SOON);
		await expect(details).toBeFocused(SOON);
	});

	test('Vault: a card is worked by the keyboard, in order', async ({
		page,
	}) => {
		await open(page, 'Vault');
		const card = page
			.getByRole('table', { name: 'Token assignments' })
			.getByRole('row')
			.nth(1);
		const replace = card.getByRole('button', { name: /^Replace the Vault/ });
		const paths = card.getByRole('button', { name: /^Change the allowed/ });
		const remove = card.getByRole('button', { name: /^Remove Vault token/ });
		await replace.focus();
		await expectFocusShown(replace);
		await page.keyboard.press('Tab');
		await expectFocusShown(paths);
		await page.keyboard.press('Tab');
		await expectFocusShown(remove);
		// Replace opens a write-only field in the card; Escape closes it
		await replace.focus();
		await page.keyboard.press('Enter');
		const field = card
			.locator('xpath=following-sibling::tr[1]')
			.getByRole('textbox');
		await expect(field).toBeFocused(SOON);
		await expect(field).toHaveValue('');
		await expect(field).toHaveAttribute('type', 'password');
		await page.keyboard.press('Escape');
		await expect(field).toBeHidden(SOON);
	});
});

/*
 * Text against what is drawn under it, in both themes, at a phone's and a
 * tablet's size; and nothing wider than the window.
 */
const measureContrast = (root) => {
	const canvas = document.createElement('canvas');
	canvas.width = canvas.height = 1;
	const context = canvas.getContext('2d', { willReadFrequently: true });
	const rgba = (color) => {
		context.clearRect(0, 0, 1, 1);
		context.fillStyle = '#000';
		context.fillStyle = color;
		context.fillRect(0, 0, 1, 1);
		const [r, g, b, a] = context.getImageData(0, 0, 1, 1).data;
		return [r, g, b, a / 255];
	};
	const over = ([r, g, b, a], [R, G, B]) => [
		r * a + R * (1 - a),
		g * a + G * (1 - a),
		b * a + B * (1 - a),
	];
	const background = (el) => {
		const layers = [];
		for (let at = el; at; at = at.parentElement) {
			const color = rgba(getComputedStyle(at).backgroundColor);
			if (color[3] > 0) layers.push(color);
			if (color[3] >= 1) break;
		}
		let result = [255, 255, 255];
		for (const layer of layers.reverse()) result = over(layer, result);
		return result;
	};
	const luminance = (rgb) => {
		const [r, g, b] = rgb.map((v) => {
			const c = v / 255;
			return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
		});
		return 0.2126 * r + 0.7152 * g + 0.0722 * b;
	};
	const ratio = (a, b) => {
		const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
		return (x + 0.05) / (y + 0.05);
	};
	const opacity = (el) => {
		let value = 1;
		for (let at = el; at; at = at.parentElement) {
			value *= parseFloat(getComputedStyle(at).opacity);
		}
		return value;
	};
	const problems = [];
	const check = (el, style, text) => {
		const size = parseFloat(style.fontSize);
		const bold = parseInt(style.fontWeight, 10) >= 700;
		// An icon's glyph is not text: 3:1 (WCAG 1.4.11)
		const icon = el.closest('.q-icon, .material-symbols-outlined');
		const needed = icon || size >= 24 || (bold && size >= 18.66) ? 3 : 4.5;
		const color = rgba(style.color);
		color[3] *= opacity(el);
		const under = background(el);
		const value = ratio(over(color, under), under);
		if (value < needed - 0.01) {
			problems.push(`${text.slice(0, 40)}: ${value.toFixed(2)} < ${needed}`);
		}
	};
	const roots = [...document.querySelectorAll(root)];
	for (const el of roots.flatMap((r) => [r, ...r.querySelectorAll('*')])) {
		const box = el.getBoundingClientRect();
		if (
			!box.width ||
			!box.height ||
			!el.checkVisibility?.({ visibilityProperty: true })
		)
			continue;
		// Disabled controls are exempt (WCAG 1.4.3)
		if (el.closest(':disabled, [aria-disabled="true"], .disabled')) continue;
		// Hidden for screen readers only
		if (getComputedStyle(el).clipPath === 'inset(50%)') continue;
		if (
			el.closest('thead') &&
			el.closest('[class*="stack-table"], .tower-audit--compact')
		)
			continue;
		const text = [...el.childNodes]
			.filter((n) => n.nodeType === Node.TEXT_NODE)
			.map((n) => n.textContent.trim())
			.join(' ')
			.trim();
		if (text) check(el, getComputedStyle(el), text);
		const before = getComputedStyle(el, '::before');
		if (el.dataset.label && before.content.includes(el.dataset.label)) {
			check(el, before, `label ${el.dataset.label}`);
		}
	}
	return [...new Set(problems)];
};

// Measured again until the page settles (a dialog fades in): what stays
// below the ratio fails
const expectTheme = async (page, what) => {
	await expect(async () => {
		const problems = await page.evaluate(
			measureContrast,
			'.q-page-container, .q-dialog',
		);
		expect(problems, `contrast of ${what}`).toEqual([]);
	}).toPass(SOON);
	const wide = await page.evaluate(
		() => document.scrollingElement.scrollWidth - innerWidth,
	);
	expect(wide, `overflow of ${what}`).toBeLessThanOrEqual(0);
};

for (const theme of ['light', 'dark']) {
	for (const size of [PHONE, TABLET]) {
		test.describe(`${theme} at ${size.width}×${size.height}`, () => {
			test.use({ viewport: size });
			test.beforeEach(async ({ page }) => {
				await page.addInitScript(
					(value) => localStorage.setItem('theme', `__q_strn|${value}`),
					theme,
				);
			});

			test('Vault and deliveries', async ({ page }) => {
				await open(page, 'Vault');
				await expect(page.locator('body.body--dark')).toHaveCount(
					theme === 'dark' ? 1 : 0,
				);
				await expectTheme(page, 'Vault');
				await open(page, 'deliveries');
				await expectTheme(page, 'deliveries');
			});

			test('audit', async ({ page }) => {
				await open(page, 'audit');
				await expectTheme(page, 'audit');
				const more = page.getByRole('button', { name: /^More filters/ });
				if (await more.count()) {
					await more.click();
					await expect(
						page.getByRole('dialog', { name: 'Filters' }),
					).toBeVisible();
					await expectTheme(page, 'More filters');
				}
			});

			test('find variable', async ({ page }) => {
				await open(page, 'find variable');
				await expectTheme(page, 'the hierarchy');
				if (size === PHONE) {
					await openContext(page);
					await expectTheme(page, 'a context');
					await page.keyboard.press('Escape');
				}
				await page.getByText('Table', { exact: true }).click();
				await expectTheme(page, 'the table');
			});
		});
	}
}

test.describe('nothing more is shown or requested', () => {
	test('find variable: passwords stay masked in cards and details', async ({
		page,
	}) => {
		await loginAsAdmin(page);
		await page.goto('/findVariable');
		await page.getByLabel('Variable name').fill('database.password');
		await page.getByRole('button', { name: 'Search', exact: true }).click();
		await expect(page.getByText(/matching variables? in/)).toBeVisible();
		await page.getByText('Table', { exact: true }).click();
		const value = page.locator('td[data-label="Value"]').first();
		await expect(value).toContainText('••••••••');
		await page.getByText('Hierarchy', { exact: true }).click();
		const sheet = await openContext(page);
		await expect(sheet.getByText('database.password').first()).toBeVisible();
		await expect(sheet.getByText('••••••••').first()).toBeVisible();
		expect(await page.content()).not.toContain('fictional-secret');
		expect(page.url()).not.toContain('fictional-secret');
	});

	test('Vault: no token reaches the page', async ({ page }) => {
		await open(page, 'Vault');
		expect(await page.content()).not.toContain('fictional');
	});

	test('the same requests narrow and wide', async ({ page }) => {
		const requests = new Set();
		page.on('request', (request) => {
			const url = new URL(request.url());
			if (
				request.resourceType() === 'xhr' ||
				request.resourceType() === 'fetch'
			) {
				requests.add(`${request.method()} ${url.pathname}`);
			}
		});
		const visit = async (size) => {
			requests.clear();
			await page.setViewportSize(size);
			for (const name of ['find variable', 'deliveries', 'audit', 'Vault']) {
				await open(page, name);
				await page.waitForLoadState('networkidle');
			}
			return [...requests].sort();
		};
		const narrow = await visit(PHONE);
		const wide = await visit({ width: 1440, height: 900 });
		expect(narrow).toEqual(wide);
	});

	test('without administration: deliveries as cards, no audit or Vault', async ({
		page,
	}) => {
		await login(page, 'viewer', 'viewer-password');
		await expect(page).toHaveURL(/\/configuration/);
		await page.goto('/deliveries');
		await expect(
			page.locator('table.tower-deliveries-table tbody tr').first(),
		).toBeVisible(SOON);
		const asked = [];
		page.on('request', (request) => {
			const data = ['xhr', 'fetch'].includes(request.resourceType());
			if (
				data &&
				/\/(audits|connections)\b/.test(new URL(request.url()).pathname)
			) {
				asked.push(request.url());
			}
		});
		// Administration's routes send to Sign in (the router's guard)
		for (const path of ['/settings/logs', '/settings/connections/vault']) {
			await page.goto(path);
			await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible(
				SOON,
			);
			await page.waitForLoadState('networkidle');
			await expect(
				page.getByRole('heading', { name: 'Audit log' }),
			).toHaveCount(0);
			await expect(page.getByText('Token assignments')).toHaveCount(0);
		}
		expect(asked).toEqual([]);
	});
});
