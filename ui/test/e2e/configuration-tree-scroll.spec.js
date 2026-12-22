import { expect, test } from '@playwright/test';
import { loginAsAdmin } from './helpers.js';
import { serveVariables, variablesOf } from './treeData.js';
import { gestures, measureScroll } from './treeScroll.js';

// A scrollbar to drag, and a screen to touch
test.use({
	hasTouch: true,
	viewport: { width: 1440, height: 900 },
	launchOptions: { ignoreDefaultArgs: ['--hide-scrollbars'] },
});

const ROW_LINES = 72;

const open = async (page) => {
	await loginAsAdmin(page);
	await serveVariables(page, variablesOf(2000, 'small'));
	await page.goto('/configuration/PROD');
	await page.getByText('Tree', { exact: true }).click();
	await page.getByRole('button', { name: 'Expand all groups' }).click();
	await expect(page.locator('.tower-row').first()).toBeVisible();
};

for (const [name, gesture] of Object.entries(gestures)) {
	test(`rows fill the viewport while it is scrolled: ${name}`, async ({
		page,
	}) => {
		await open(page);
		if (name === 'keyboard') {
			await page.locator('.tower-treegrid__row').first().focus();
		}
		const shown = await measureScroll(page, gesture);
		// It was scrolled, and recorded
		expect(shown.scrolled).toBeGreaterThan(shown.viewport * 4);
		expect(shown.paintedFrames).toBeGreaterThan(15);
		// Painted frames and the page's own view of them
		expect(shown.longestGapPx).toBeLessThan(ROW_LINES);
		expect(shown.leastCovered).toBeGreaterThan(0.99);
		// The rows are those of the position, not the last ones held in view for
		// longer than a frame or two
		expect(shown.longestLateRun).toBeLessThan(3);
		// At most two and a half viewports of the lowest rows
		expect(shown.mostRows).toBeLessThan((shown.viewport / 36) * 2.5 + 3);
	});
}

test('the measure tells a window that waits for the scroll to end', async ({
	page,
}) => {
	await open(page);
	// As Quasar's virtual scroll does: 35 ms after the last scroll event
	await page.evaluate(() => {
		let timer;
		window.addEventListener(
			'scroll',
			(event) => {
				if (event.late) return;
				event.stopImmediatePropagation();
				clearTimeout(timer);
				timer = setTimeout(() => {
					const late = new Event('scroll');
					late.late = true;
					event.target.dispatchEvent(late);
				}, 35);
			},
			true,
		);
	});
	const held = await measureScroll(page, gestures.wheel);
	expect(held.longestGapPx).toBeLessThan(ROW_LINES);
	expect(held.longestLateRun).toBeGreaterThan(30);

	// And without the block that holds the last rows in view
	await page.evaluate(() => {
		const block = document.querySelector('.tower-treegrid__block');
		const release = () => {
			if (block.style.position !== 'static') block.style.position = 'static';
		};
		release();
		new MutationObserver(release).observe(block, { attributes: true });
		document.querySelector('.tower-treegrid__scroller').scrollTop = 0;
	});
	await page.waitForTimeout(300);
	const empty = await measureScroll(page, gestures.wheel);
	expect(empty.blankFrames).toBeGreaterThan(10);
});
