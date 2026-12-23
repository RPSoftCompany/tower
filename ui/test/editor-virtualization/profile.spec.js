import { expect, test } from '@playwright/test';

test.skip(
	!process.env.TOWER_EDITOR_PROFILE,
	'Opt-in editor performance profile',
);

test('compare mounted rows and scrolling in a production browser build', async ({
	browser,
}, testInfo) => {
	test.setTimeout(300_000);
	const results = [];
	for (const editor of ['configuration', 'constants']) {
		for (const size of [100, 1000, 5000, 10000]) {
			for (let trial = 0; trial < 2; trial++) {
				const modes = trial ? ['virtual', 'baseline'] : ['baseline', 'virtual'];
				for (const mode of modes) {
					const page = await browser.newPage({
						viewport: { width: 1440, height: 900 },
					});
					try {
						await page.goto(
							`http://127.0.0.1:35452/?size=${size}&mode=${mode}&editor=${editor}`,
						);
						await expect
							.poll(
								() =>
									page.evaluate(
										() =>
											performance.getEntriesByName('editor-prototype-render')
												.length,
									),
								{ timeout: 60_000 },
							)
							.toBe(1);
						const measured = await page.evaluate(async () => {
							const viewport = document.querySelector('.prototype-viewport');
							const nodes = [...viewport.querySelectorAll('[data-row-id]')];
							const heights = nodes.map(
								(node) => node.getBoundingClientRect().height,
							);
							const first = {
								renderMs: performance.getEntriesByName(
									'editor-prototype-render',
								)[0].duration,
								rows: nodes.length,
								elements: viewport.querySelectorAll('*').length,
								minHeight: Math.min(...heights),
								maxHeight: Math.max(...heights),
							};
							const nextFrame = () => new Promise(requestAnimationFrame);
							const deltas = [];
							const start = viewport.getBoundingClientRect();
							let previous = await nextFrame();
							let blank = 0;
							for (let frame = 0; frame < 36; frame++) {
								viewport.scrollTop += 56;
								const current = await nextFrame();
								deltas.push(current - previous);
								previous = current;
								if (
									!document
										.elementFromPoint(
											start.left + 20,
											start.top + start.height / 2,
										)
										?.closest('[data-row-id]')
								)
									blank++;
							}
							deltas.sort((a, b) => a - b);
							return {
								...first,
								p95FrameMs: deltas[Math.ceil(deltas.length * 0.95) - 1],
								maxFrameMs: deltas.at(-1),
								blankSamples: blank,
							};
						});
						const result = {
							editor,
							size,
							mode,
							trial: trial + 1,
							...measured,
						};
						results.push(result);
						console.log(JSON.stringify(result));
					} finally {
						await page.close();
					}
				}
			}
		}
	}
	await testInfo.attach('editor-profiles', {
		contentType: 'application/json',
		body: JSON.stringify(results, null, 2),
	});
});
