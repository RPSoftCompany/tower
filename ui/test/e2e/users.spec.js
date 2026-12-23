import { expect, test } from '@playwright/test';
import { api, getAdminToken, loginAsAdmin, setProviders } from './helpers.js';

/**
 * Users of several kinds, with names unique to this run
 */
const setUp = async (request) => {
	const token = await getAdminToken();
	const id = Date.now().toString(36);
	const create = (user) =>
		api(
			'POST',
			'/members',
			{
				newUser: false,
				technicalUser: false,
				blocked: false,
				groups: [],
				password: 'An-initial-password-1',
				...user,
			},
			token,
		);

	const local = `local-${id}`;
	const email = `sso-${id}@example.com`;
	const sso = `google:${email}`;
	await create({ username: local, display: local, type: 'local' });
	// External accounts can only be provisioned by a verified sign-in.
	if (request) {
		await setProviders({ subject: id, email });
		try {
			const response = await request.get('/sso/google/login');
			expect(new URL(response.url()).pathname).toBe('/sso/callback');
		} finally {
			await setProviders({});
		}
	}

	return { token, local, sso };
};

const openUsers = async (page) => {
	await loginAsAdmin(page);
	await page.goto('/settings/users');
	await expect(page.getByRole('list', { name: 'Users' })).toBeVisible();
};

const details = (page) => page.getByRole('region', { name: 'User details' });

const userButton = (page, name) =>
	page.getByRole('list', { name: 'Users' }).getByRole('button', { name });

test('finds users, and says so when none match', async ({ page }) => {
	const { local } = await setUp();
	await openUsers(page);

	await expect(page.getByText(/^\d+ accounts$/)).toBeVisible();
	await expect(
		page.getByText('Select a user to view and manage their account.'),
	).toBeVisible();

	await page.getByLabel('Find user').fill(local);
	await expect(page.getByText(/^1 of \d+ accounts$/)).toBeVisible();
	await expect(userButton(page, local)).toBeVisible();

	await page.getByLabel('Find user').fill('nobody-has-this-name');
	await expect(page.getByText('No users match your search.')).toBeVisible();
	await page.getByRole('button', { name: 'Clear search' }).click();
	await expect(userButton(page, local)).toBeVisible();
});

test('blocking is confirmed, pending until saved, and can be discarded', async ({
	page,
}) => {
	const { token, local } = await setUp();
	await openUsers(page);
	await userButton(page, local).click();
	await expect(page.getByRole('heading', { name: local })).toBeVisible();

	// Cancelled: nothing changes
	await details(page).getByRole('button', { name: 'Block user' }).click();
	await page
		.getByRole('dialog')
		.getByRole('button', { name: 'Cancel' })
		.click();
	await expect(page.getByText('Will be blocked when you save.')).toHaveCount(0);

	// Confirmed: pending, then discarded
	await details(page).getByRole('button', { name: 'Block user' }).click();
	await page
		.getByRole('dialog')
		.getByRole('button', { name: 'Block user' })
		.click();
	await expect(page.getByText('Will be blocked when you save.')).toBeVisible();
	await expect(page.getByText('1 unsaved change')).toBeVisible();
	await page.getByRole('button', { name: 'Discard' }).click();
	await expect(page.getByText('Will be blocked when you save.')).toHaveCount(0);

	// Saved
	await details(page).getByRole('button', { name: 'Block user' }).click();
	await page
		.getByRole('dialog')
		.getByRole('button', { name: 'Block user' })
		.click();
	await page.getByRole('button', { name: 'Save changes' }).click();
	await expect(userButton(page, local)).toContainText('Blocked');
	await expect(
		page.getByRole('button', { name: 'Unblock user' }),
	).toBeVisible();

	const members = await api('GET', '/members', null, token);
	expect(members.find((el) => el.username === local).blocked).toBe(true);
});

test('asks before leaving a user with unsaved changes', async ({
	page,
	request,
}) => {
	const { local, sso } = await setUp(request);
	await openUsers(page);
	await userButton(page, local).click();

	await page.getByRole('button', { name: 'Reset password' }).click();
	await expect(
		page.getByText('A temporary password will be generated when you save.'),
	).toBeVisible();

	// Kept
	await userButton(page, sso).click();
	await page.getByRole('button', { name: 'Keep editing' }).click();
	await expect(page.getByRole('heading', { name: local })).toBeVisible();
	await expect(page.getByText('1 unsaved change')).toBeVisible();

	// Discarded
	await userButton(page, sso).click();
	await page.getByRole('button', { name: 'Discard changes' }).click();
	await expect(page.getByRole('heading', { name: sso })).toBeVisible();
	await expect(page.getByText('1 unsaved change')).toHaveCount(0);
});

test('single sign-on accounts have no password to reset', async ({
	page,
	request,
}) => {
	const { sso } = await setUp(request);
	await openUsers(page);
	await userButton(page, sso).click();

	await expect(page.getByText('Single sign-on').first()).toBeVisible();
	await expect(page.getByText('External authentication')).toBeVisible();
	await expect(
		page.getByRole('button', { name: 'Reset password' }),
	).toHaveCount(0);
});

test('a technical user gets a token after confirming and saving', async ({
	page,
}) => {
	const { local } = await setUp();
	await openUsers(page);
	await userButton(page, local).click();

	await page.getByRole('button', { name: 'Set as technical user' }).click();
	await expect(page.getByText('The access token never expires.')).toBeVisible();
	await page
		.getByRole('dialog')
		.getByRole('button', { name: 'Set as technical user' })
		.click();
	await page.getByRole('button', { name: 'Save changes' }).click();

	await expect(page.getByText('Access token', { exact: true })).toBeVisible();
	await expect(
		page.getByRole('button', { name: 'Revoke technical user' }),
	).toBeVisible();
	await expect(userButton(page, local)).toContainText('Technical');
});

test('adds a user with a temporary password', async ({ page }) => {
	const { local } = await setUp();
	await openUsers(page);

	await page.getByRole('button', { name: 'Add user' }).click();
	await page.getByLabel('Username').fill(local);
	await expect(
		page.getByText('A user with this username exists already').first(),
	).toBeVisible();
	await expect(
		page.getByRole('button', { name: 'Save changes' }),
	).toBeDisabled();

	const name = `${local}-new`;
	await page.getByLabel('Username').fill(name);
	await page.getByRole('button', { name: 'Save changes' }).click();
	await expect(page.getByText(`Temporary password of ${name}`)).toBeVisible();
	await expect(page.getByRole('heading', { name })).toBeVisible();
});
