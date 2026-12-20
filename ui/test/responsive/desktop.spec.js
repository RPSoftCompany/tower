import { expect, test } from '@playwright/test';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { loginAsAdmin } from '../e2e/helpers.js';
import { openPage, PAGES, settled } from './pages.js';

/*
 * The accepted desktop layouts. Work on small windows must not move anything
 * in them. Places, sizes and colors are compared, not images: those depend on
 * the machine. --update-snapshots writes the references again.
 *
 * With DESKTOP_IMAGES=<directory>, images are compared as well, on a machine
 * that wrote them there before with --update-snapshots.
 */
const WIDTHS = [1100, 1440];
const TOLERANCE = 2;
const images = process.env.DESKTOP_IMAGES;

const slug = (name) => name.toLowerCase().replace(/\W+/g, '-');

const measure = () => {
	const PARTS =
		'aside, nav, main, section, form, h1, h2, h3, table, th, button, a[href], label, textarea, .q-field, .tower-entity-list, .tower-detail, .tower-data-card, .tower-save-bar, .tower-history, [role=tab], [role=row], [role=complementary]';
	const found = [];
	for (const el of document.querySelectorAll(PARTS)) {
		if (
			!el.checkVisibility({ opacityProperty: true, visibilityProperty: true })
		) {
			continue;
		}
		const { x, y, width, height } = el.getBoundingClientRect();
		if (width < 2 || height < 2) continue;
		if (
			x >= innerWidth ||
			y >= innerHeight ||
			x + width <= 0 ||
			y + height <= 0
		) {
			continue;
		}
		const name = (el.getAttribute('aria-label') || el.innerText || '')
			.trim()
			.replace(/\s+/g, ' ')
			.slice(0, 40);
		const style = getComputedStyle(el);
		found.push({
			what: `${el.tagName.toLowerCase()} ${name}`.trim(),
			box: [x, y, width, height].map(Math.round),
			colors: `${style.color} ${style.backgroundColor}`,
		});
	}
	return found;
};

for (const target of PAGES) {
	for (const width of WIDTHS) {
		test(`${target.name} at ${width}`, async ({ page }, info) => {
			const parts = {};
			await page.setViewportSize({ width, height: 900 });
			await loginAsAdmin(page);
			for (const theme of ['dark', 'light']) {
				await page.evaluate(
					(value) => localStorage.setItem('theme', `__q_strn|${value}`),
					theme,
				);
				await openPage(page, target);
				// Nothing under the pointer or with the focus
				await page.mouse.move(0, 0);
				await page.evaluate(() => document.activeElement?.blur());
				await page.waitForTimeout(400);
				await settled(page);
				parts[theme] = await page.evaluate(measure);
				if (images) {
					await expect
						.soft(page)
						.toHaveScreenshot(`${slug(target.name)}-${width}-${theme}.png`, {
							animations: 'disabled',
							caret: 'hide',
							mask: target.mask?.(page),
							maxDiffPixels: 50,
						});
				}
			}

			const file = fileURLToPath(
				new URL(
					`./references/${slug(target.name)}-${width}.json`,
					import.meta.url,
				),
			);
			if (info.config.updateSnapshots === 'all') {
				const lines = (list) =>
					`[\n${list.map((el) => JSON.stringify(el)).join(',\n')}\n]`;
				writeFileSync(
					file,
					`{"dark": ${lines(parts.dark)},\n"light": ${lines(parts.light)}}\n`,
				);
				return;
			}
			const reference = JSON.parse(readFileSync(file, 'utf8'));
			for (const theme of ['dark', 'light']) {
				const names = (list) => list.map((el) => el.what);
				expect(names(parts[theme])).toEqual(names(reference[theme]));
				const moved = parts[theme].flatMap((el, index) => {
					const before = reference[theme][index];
					const same =
						el.colors === before.colors &&
						el.box.every(
							(value, side) => Math.abs(value - before.box[side]) <= TOLERANCE,
						);
					return same ? [] : [{ what: el.what, before, after: el }];
				});
				expect(moved, theme).toEqual([]);
			}
		});
	}
}
