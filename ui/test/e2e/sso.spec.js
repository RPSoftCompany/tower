import { expect, test } from '@playwright/test';
import { api, getAdminToken, setProviders } from './helpers.js';

test.beforeEach(() => setProviders({}));

const loginWith = async (page, provider) => {
	await page.goto('/login');
	await page.getByRole('button', { name: `Sign in with ${provider}` }).click();
};

for (const [provider, username, denied] of [
	['Google', 'google:alice@example.com', { domain: 'evil.com' }],
	['GitHub', 'github:alice', { notMember: true }],
]) {
	test(`${provider}: logs in`, async ({ page }) => {
		const token = await getAdminToken();

		await loginWith(page, provider);
		await expect(page.getByText('You have no access yet')).toBeVisible();

		const members = await api('GET', '/members', null, token);
		const member = members.find((el) => el.username === username);
		await api(
			'PATCH',
			`/members/${member._id}`,
			{ groups: ['viewers'] },
			token,
		);

		await page.getByText('Back to sign in').click();
		await loginWith(page, provider);
		await expect(page).toHaveURL('/configuration');

		const audits = await api('GET', '/audits', null, token);
		expect(
			audits.filter((el) => el.entity === 'sso' && el.user === username),
		).toHaveLength(2);
	});

	test(`${provider}: rejects others`, async ({ page, context }) => {
		await setProviders(denied);
		await loginWith(page, provider);
		await expect(
			page.getByText('This account is not allowed to sign in to Tower.'),
		).toBeVisible();
		await expect(page).toHaveURL('/login');
		expect(await context.cookies()).toEqual([]);
	});

	test(`${provider}: can be cancelled`, async ({ page }) => {
		await setProviders({ cancel: true });
		await loginWith(page, provider);
		await expect(page.getByText('Sign-in was cancelled')).toBeVisible();
	});
}
