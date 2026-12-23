import { appendFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { loginAsAdmin } from '../e2e/helpers.js';
import { knownLayout } from './known.js';
import { measureLayout } from './layout.js';
import { openPage, PAGES, settled } from './pages.js';

const SIZES = {
	chromium: [
		[1440, 900],
		[1100, 900],
		[900, 900],
		[768, 1024],
		[430, 932],
		[390, 844],
		[375, 667],
		[320, 667],
		[667, 375],
	],
	// The engine differs, not the stylesheet: the sizes of phones are enough
	webkit: [
		[390, 844],
		[375, 667],
		[667, 375],
	],
};

const LISTS = PAGES.filter((el) => el.list).map((el) => ({
	...el,
	name: `${el.name}, list`,
	open: undefined,
}));

/*
 * Measured at each window of the page, from the top: parts below are only
 * shown when they are scrolled to.
 */
const measureScrolled = async (page) => {
	const found = new Map();
	for (let step = 0; ; step++) {
		const more = await page.evaluate((step) => {
			const scrollers = [
				document.scrollingElement,
				...document.querySelectorAll('.q-page-container *'),
			].filter(
				(el) =>
					el.scrollHeight > el.clientHeight + 1 &&
					(el === document.scrollingElement ||
						/auto|scroll/.test(getComputedStyle(el).overflowY)),
			);
			// The outermost one that scrolls: the page or its content
			const outer = scrollers.find(
				(el) => !scrollers.some((other) => other !== el && other.contains(el)),
			);
			if (!outer) return false;
			outer.scrollTop = step * outer.clientHeight * 0.8;
			return outer.scrollTop + outer.clientHeight < outer.scrollHeight - 1;
		}, step);
		await settled(page);
		for (const el of await page.evaluate(measureLayout)) {
			found.set(`${el.kind} ${el.what}`, el);
		}
		if (!more || step >= 8) break;
	}
	await page.evaluate(() => {
		for (const el of document.querySelectorAll('*')) el.scrollTop = 0;
	});
	return [...found.values()];
};

for (const target of [...PAGES, ...LISTS]) {
	test(`layout of ${target.name}`, async ({ page }, { project }) => {
		test.setTimeout(60000);
		const problems = [];
		await page.setViewportSize({ width: 1440, height: 900 });
		await loginAsAdmin(page);
		await openPage(page, target);
		// Kept open while the window changes, as when a phone is turned
		for (const [width, height] of SIZES[project.name]) {
			await page.setViewportSize({ width, height });
			await settled(page);
			const defects = await measureScrolled(page);
			// Every defect, not only new ones: LAYOUT_REPORT=<file>
			if (process.env.LAYOUT_REPORT) {
				const line = { project: project.name, page: target.name };
				line.size = `${width}x${height}`;
				for (const el of defects) {
					const entry = { ...line, kind: el.kind, what: el.what };
					appendFileSync(
						process.env.LAYOUT_REPORT,
						`${JSON.stringify(entry)}\n`,
					);
				}
			}
			problems.push(
				...knownLayout(
					project.name,
					target.name,
					`${width}x${height}`,
					defects,
				),
			);
		}
		expect(problems).toEqual([]);
	});
}
