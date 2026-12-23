import { expect } from '@playwright/test';

/*
 * Synthetic configurations to compare in Archive and Time archive. Only the
 * values of Environment exist; their versions are answered in place of the
 * server's. No secret is real.
 */

const id = (n) => String(n).padStart(24, '0');

/** Values of Environment for this run, and how to remove them again. */
export const addEnvironments = async (api, token, names) => {
	const models = [];
	for (const name of names) {
		models.push(
			await api(
				'POST',
				'/configurationModels',
				{
					base: 'Environment',
					name,
					rules: [],
					restrictions: [],
					options: { hasRestrictions: false, forceComment: false },
				},
				token,
			),
		);
	}
	return async () => {
		for (const { _id } of models) {
			await api('DELETE', `/configurationModels/${_id}`, null, token);
		}
	};
};

/** A password as the server answers it: where it is saved, never its value. */
export const savedPassword = (name) => ({
	name,
	type: 'password',
	source: { kind: 'configurations', id: id(9), name },
});

/**
 * Answers with these versions: `{ NAME: [variables of version 1, …] }`. Time
 * archive finds the version of the day of the month asked for: the first on the
 * 1st, the second on the 2nd and so on, the last one from then on.
 */
export const serveComparison = async (page, configurations) => {
	const versions = Object.fromEntries(
		Object.entries(configurations).map(([name, list], place) => [
			name,
			list.map((variables, index) => ({
				_id: id(100 * (place + 1) + index),
				Environment: name,
				version: index + 1,
				effectiveDate: new Date(
					Date.UTC(2024, place, 1, index + 1),
				).toISOString(),
				createdBy: { username: 'admin', type: 'local' },
				variables,
			})),
		]),
	);
	const requests = [];
	const read = (route) => {
		const url = new URL(route.request().url());
		requests.push(url.pathname);
		return [JSON.parse(url.searchParams.get('filter')), url];
	};
	await page.route(/\/configurations\/count\?filter=/, (route) => {
		const [{ where }] = read(route);
		return route.fulfill({ json: versions[where.Environment]?.length ?? 0 });
	});
	await page.route(/\/configurations\?filter=/, (route) => {
		const [{ where }] = read(route);
		const all = versions[where.Environment] ?? [];
		return route.fulfill({
			json:
				where.version === undefined
					? [...all].reverse().slice(0, 20)
					: all.filter((el) => el.version === where.version),
		});
	});
	await page.route(/\/configurations\/findByDate/, (route) => {
		const [where, url] = read(route);
		const all = versions[where.Environment] ?? [];
		const asked = new Date(url.searchParams.get('date'));
		return route.fulfill({
			json: all[Math.min(all.length, Math.max(1, asked.getDate())) - 1] ?? null,
		});
	});
	return requests;
};

/** Chooses a value of Environment and adds its configuration. */
export const addToComparison = async (page, ...names) => {
	for (const name of names) {
		const button = page.getByRole('button', {
			name: /^(Select Environment|Change Environment value)$/,
		});
		await button.click();
		// Open, it has the focus. A value chosen before that gives the focus back
		// late, from whatever has it by then
		await expect(page.locator('.q-menu :focus')).toHaveCount(1);
		await page
			.getByRole('listbox', { name: 'Values of Environment' })
			.getByRole('option', { name, exact: true })
			.click();
		await expect(page.getByText('Ready to add')).toBeVisible();
		await page.getByRole('button', { name: 'Add to comparison' }).click();
		await expect(
			page.getByRole('region', { name: 'Comparison' }).getByText(name).first(),
		).toBeVisible();
	}
};

/** Chooses the Table or the Tree of the variables compared. */
export const showAs = (page, view) =>
	page
		.getByRole('radiogroup', { name: 'Variables' })
		.getByText(view, { exact: true })
		.click();
