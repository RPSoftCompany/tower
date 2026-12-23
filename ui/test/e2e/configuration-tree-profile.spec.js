import { expect, test } from '@playwright/test';
import { performance } from 'node:perf_hooks';
import {
	buildVariableHierarchy,
	getVisibleRows,
} from '../../src/components/configuration/variableHierarchy';
import { detectVariableSeparator } from '../../src/components/configuration/detectVariableSeparator';
import { api, getAdminToken, loginAsAdmin } from './helpers.js';
import {
	addLowerBase,
	baseName,
	serveConstants,
	serveVariables,
	shapes,
	variablesOf,
} from './treeData.js';
import { gestures, measureScroll } from './treeScroll.js';

/*
 * Times of the Configuration and Constants pages with many variables, as JSON
 * lines:
 *
 * TOWER_TREE_PROFILE=1 npm test -- configuration-tree-profile
 *
 * TOWER_TREE_SIZES, TOWER_TREE_SHAPES and TOWER_TREE_PAGES choose fewer.
 * TOWER_TREE_VIEWS=table measures a build without the tree.
 */
const list = (name, all) => (process.env[name] ?? all).split(',');
const sizes = list('TOWER_TREE_SIZES', '100,1000,5000,10000').map(Number);
const chosen = list('TOWER_TREE_SHAPES', Object.keys(shapes).join());
const views = list('TOWER_TREE_VIEWS', 'table,tree');
const pages = list('TOWER_TREE_PAGES', 'configuration,constants');

test.skip(!process.env.TOWER_TREE_PROFILE, 'Opt-in performance profile');
test.use({
	hasTouch: true,
	viewport: { width: 1440, height: 900 },
	launchOptions: { ignoreDefaultArgs: ['--hide-scrollbars'] },
});

/**
 * Time from an action on the page to the frame after its result is there.
 * Most fields hand on what is typed 300 ms later: that wait is left out.
 */
const timed = (page, action) =>
	page.evaluate(async ({ click, type, into, until, gone, wait = 300 }) => {
		const frame = () => new Promise(requestAnimationFrame);
		await frame();
		const target = document.querySelector(click ?? into);
		const start = performance.now();
		if (click) {
			target.click();
		} else {
			const { set } = Object.getOwnPropertyDescriptor(
				HTMLInputElement.prototype,
				'value',
			);
			set.call(target, type);
			target.dispatchEvent(new Event('input', { bubbles: true }));
		}
		while (
			(until && !document.querySelector(until)) ||
			(gone && document.querySelector(gone))
		) {
			await frame();
		}
		await frame();
		return Math.round(performance.now() - start - (click ? 0 : wait));
	}, action);

const FILTER = '.tower-search-toolbar input';
const radio = (value) => `.tower-segmented input[value=${value}]`;

for (const place of pages) {
	const constants = place === 'constants';
	const counted = constants
		? /\/constantVariables\/count\?filter=/
		: /\/configurations\/count\?filter=/;

	test.describe(place, () => {
		let removeBase;
		test.beforeAll(async () => {
			if (constants) {
				removeBase = await addLowerBase(
					api,
					await getAdminToken(),
					baseName('ProfileScope'),
				);
			}
		});
		test.afterAll(() => removeBase?.());

		for (const size of sizes) {
			for (const shape of chosen) {
				test(`profiles ${size} variables, ${shape}, ${place}`, async ({
					page,
				}) => {
					test.setTimeout(180_000);
					const variables = variablesOf(size, shape);
					const names = variables
						.map(({ name }) => ({ id: name, name }))
						.sort((a, b) => a.name.localeCompare(b.name));
					// A text from the middle, out of view until it is searched for
					const values = new Map(variables.map((el) => [el.name, el]));
					const wanted = names
						.slice(size / 2)
						.find(({ name }) => values.get(name).type === 'string').name;
					const first = `[data-variable="${names[0].name}"]`;
					const row = `[data-variable="${wanted}"]`;
					const result = { place, size, shape };

					await loginAsAdmin(page);
					await (constants ? serveConstants : serveVariables)(page, variables);

					for (const view of views) {
						const own = (result[view] = {});
						await page.goto('/configuration/PROD');
						if (view === 'tree') {
							await expect(page.locator('.tower-row').first()).toBeVisible();
							own.switchToMs = await timed(page, {
								click: radio('tree'),
								until: '.tower-treegrid__row',
							});
						}
						// From the answer of the server to the first rows
						let answered;
						await page.route(counted, (route) => {
							answered = Date.now();
							return route.fulfill({ json: 1 });
						});
						await page.reload();
						await page
							.locator('[data-variable], .tower-treegrid__row')
							.first()
							.waitFor();
						own.initialMs = Date.now() - answered;

						if (view === 'tree') {
							const [expandAll, collapseAll] = ['Expand', 'Collapse'].map(
								(verb) => `[aria-label="${verb} all groups"]`,
							);
							const oneGroup = '.tower-treegrid__group .tower-treegrid__toggle';
							own.expandGroupMs = await timed(page, {
								click: oneGroup,
								until: '.tower-treegrid__group[aria-expanded=true]',
							});
							own.collapseGroupMs = await timed(page, {
								click: oneGroup,
								gone: '.tower-treegrid__group[aria-expanded=true]',
							});
							own.expandAllMs = await timed(page, {
								click: expandAll,
								until: '.tower-treegrid__group[aria-expanded=true]',
							});
							own.collapseAllMs = await timed(page, {
								click: collapseAll,
								gone: '.tower-treegrid__group[aria-expanded=true]',
							});
							await page.locator(expandAll).click();
						}
						await page.waitForTimeout(300);
						Object.assign(
							own,
							await page.evaluate(() => ({
								rowElements: document.querySelectorAll(
									'[data-variable], .tower-treegrid__group',
								).length,
								editors: document.querySelectorAll('.tower-row').length,
								elements:
									document.querySelectorAll('.tower-variables *').length,
							})),
						);
						const edited = await page
							.locator('.tower-row__value input[type=text]')
							.first()
							.getAttribute('aria-label');
						own.editMs = await timed(page, {
							into: `input[aria-label="${edited}"]`,
							type: 'edited',
							// Constants with a password to enter offer no saving
							until: shape === 'uneven' ? '.tower-modified' : '.tower-save-bar',
							wait: constants ? 0 : 300,
						});
						own.filterMs = await timed(page, {
							into: FILTER,
							type: wanted,
							until: `${row} .tower-row`,
							gone: first,
						});
						own.clearFilterMs = await timed(page, {
							into: FILTER,
							type: '',
							until: first,
						});
						if (view === 'tree') {
							// It takes a press on the scrollbar while it fades out
							await expect(page.locator('.q-inner-loading')).toHaveCount(0);
							for (const name of ['wheel', 'scrollbar']) {
								await page
									.locator('.tower-treegrid__scroller')
									.evaluate((el) => (el.scrollTop = 0));
								own[name] = await measureScroll(page, gestures[name]);
							}
							own.switchBackMs = await timed(page, {
								click: radio('table'),
								until: '.tower-configuration-row .tower-row',
							});
						}
					}

					const start = performance.now();
					const separator = detectVariableSeparator(
						names.map(({ name }) => name),
					);
					const detected = performance.now();
					const hierarchy = buildVariableHierarchy(names, separator);
					const built = performance.now();
					getVisibleRows(hierarchy, new Set());
					result.detectMs = Number((detected - start).toFixed(1));
					result.hierarchyMs = Number((built - detected).toFixed(1));
					console.log(`TOWER_TREE_PROFILE ${JSON.stringify(result)}`);
				});
			}
		}
	});
}
