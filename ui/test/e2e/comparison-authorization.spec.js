import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { addEnvironments, addToComparison, showAs } from './compareData.js';
import { api, choose, getAdminToken, login, variableMenu } from './helpers.js';

const suffix = randomUUID().replaceAll('-', '').slice(0, 8).toUpperCase();
const [A, B, HIDDEN] = ['A', 'B', 'HIDDEN'].map(
	(name) => `AUDIT${suffix}${name}`,
);
const privateGroup = 'restricted-branch';
const privateName = `${privateGroup}/credential`;
const privateValue = 'fictional-restricted-value-904';
const passwordName = 'app/secret';
const password = 'fictional-saved-password-705';

const text = (name, value) => ({ name, type: 'string', value });
const masked = (value) => ({ name: passwordName, type: 'password', value });

let cleanup;
let roleId;
let admin;
test.beforeAll(async () => {
	admin = await getAdminToken();
	cleanup = await addEnvironments(api, admin, [A, B, HIDDEN]);
	const role = await api(
		'POST',
		'/Roles',
		{
			name: `configurationModel.Environment.${HIDDEN}.view`,
		},
		admin,
	);
	roleId = role._id;
	const save = (Environment, basedOnVersion, variables) =>
		api(
			'POST',
			'/configurations',
			{ Environment, basedOnVersion, variables },
			admin,
		);
	await save(A, 0, [text('app/value', 'first'), masked(password)]);
	await save(A, 1, [
		text('app/value', 'second'),
		text('app/empty', ''),
		masked(password),
	]);
	await save(B, 0, [
		text('app/value', 'compare'),
		masked('fictional-other-password-706'),
	]);
	await save(HIDDEN, 0, [
		text(privateName, privateValue),
		text('older/private', 'fictional-old-708'),
	]);
	await save(HIDDEN, 1, [text(privateName, privateValue)]);
});

test.afterAll(async () => {
	await cleanup?.();
	if (roleId) await api('DELETE', `/Roles/${roleId}`, null, admin);
});

const filterValue = (where) => encodeURIComponent(JSON.stringify(where));
const where = (Environment) => ({ Environment });
const grid = (page) =>
	page.getByRole('treegrid', { name: 'Variables compared' });
const row = (page, name) => grid(page).locator(`[data-variable="${name}"]`);
const blank = "Variable doesn't exist in this version";

for (const { pagePath, name } of [
	{ pagePath: '/archive', name: 'Archive' },
	{ pagePath: '/timeArchive', name: 'Time Archive' },
]) {
	test(`${name} only exposes authorized paths, history and comparison data`, async ({
		page,
	}) => {
		const reveals = [];
		page.on('request', (request) => {
			if (new URL(request.url()).pathname.endsWith('/reveal'))
				reveals.push(request.method());
		});
		await login(page, 'viewer', 'viewer-password');
		await expect(page).toHaveURL('/configuration');
		await page.goto(pagePath);

		await page
			.getByRole('button', { name: 'Select Environment', exact: true })
			.click();
		const levels = page.getByRole('listbox', { name: 'Values of Environment' });
		await expect(
			levels.getByRole('option', { name: A, exact: true }),
		).toBeVisible();
		await expect(
			levels.getByRole('option', { name: HIDDEN, exact: true }),
		).toHaveCount(0);
		await page.keyboard.press('Escape');
		await expect(levels).toHaveCount(0);

		// Check the real endpoints with this same browser session.
		const get = async (endpoint) => {
			const response = await page.request.get(endpoint, {
				headers: { 'X-Requested-With': 'Tower' },
			});
			expect(response.ok(), endpoint).toBe(true);
			return response.text();
		};
		const readHistory = (environment, version) =>
			`/configurations?filter=${filterValue({
				where: { ...where(environment), ...(version ? { version } : {}) },
			})}`;
		const dateRead = (environment) =>
			`/configurations/findByDate?filter=${filterValue(where(environment))}&date=${encodeURIComponent(new Date().toISOString())}`;
		expect(
			JSON.parse(await get(readHistory(A)))
				.map((entry) => entry.version)
				.sort(),
		).toEqual([1, 2]);
		expect(JSON.parse(await get(readHistory(HIDDEN)))).toEqual([]);
		expect(JSON.parse(await get(readHistory(HIDDEN, 1)))).toEqual([]);
		expect(
			JSON.parse(
				await get(
					`/configurations/count?filter=${filterValue({ where: where(HIDDEN) })}`,
				),
			),
		).toBe(0);
		expect(JSON.parse(await get(dateRead(A))).Environment).toBe(A);
		expect(['null', '']).toContain(await get(dateRead(HIDDEN)));

		await addToComparison(page, A, B);
		await showAs(page, 'Tree');
		await page.getByRole('button', { name: 'Expand all groups' }).click();
		await expect(grid(page).getByRole('columnheader')).toHaveCount(4);
		await expect(grid(page)).toHaveAttribute('aria-rowcount', '5');
		await page.getByLabel('Show differences', { exact: true }).click();
		const values = (name) =>
			row(page, name)
				.getByRole('gridcell')
				.filter({
					hasNot: page.getByRole('button', { name: /^Actions for variable/ }),
				});
		await expect(values('app/value')).toHaveText(['second', 'compare']);
		await expect(values('app/empty')).toHaveText(['Empty value', blank]);
		await expect(values(passwordName)).toHaveText([
			'••••••••',
			/••••••••\s*Not compared/,
		]);
		await expect(
			grid(page).getByRole('button', { name: 'Show value' }),
		).toHaveCount(0);
		await expect(grid(page)).not.toContainText(privateGroup);
		await expect(grid(page)).not.toContainText(password);

		await choose(await variableMenu(page, passwordName), 'Details');
		const details = page.getByRole('dialog', { name: 'Variable details' });
		await expect(details.getByRole('region')).toHaveCount(2);
		await expect(details).not.toContainText(password);
		await expect(
			details.getByRole('button', { name: 'Show value' }),
		).toHaveCount(0);
		await page.keyboard.press('Escape');
		await expect(details).toHaveCount(0);

		const query = page.getByRole('textbox', { name: 'Filter variables' });
		for (const text of [privateValue, privateName, password]) {
			await query.fill('app/value');
			await expect(row(page, 'app/value')).toBeVisible();
			await query.fill(text);
			await expect(grid(page).locator('[data-variable]')).toHaveCount(0);
			await expect(grid(page).locator('.tower-treegrid__group')).toHaveCount(0);
		}
		await query.fill('app/value');
		await expect(row(page, 'app/value')).toBeVisible();
		await expect(row(page, passwordName)).toHaveCount(0);
		expect(reveals).toEqual([]);
	});
}
