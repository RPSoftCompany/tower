import { expect, test } from '@playwright/test';
import { createPinia } from 'pinia';
import { userStore } from '../../src/stores/user';

test('stores the authenticated username separately and clears it on logout', () => {
	const user = userStore(createPinia());
	user.setUserDetails('operator', 'Shared Display Name', [], false);
	expect(user.username).toBe('operator');
	expect(user.name).toBe('Shared Display Name');
	user.logout();
	expect(user.username).toBe('');
	expect(user.isLoggedIn).toBe(false);
	user.setUserDetails('another-user', 'Shared Display Name', [], true);
	expect(user.username).toBe('another-user');
});

test('restores the authenticated username from the existing session response', async () => {
	const user = userStore(createPinia());
	const session = {
		axios: {
			get: async (route: string) => {
				expect(route).toBe('/members/getUserData');
				return {
					status: 200,
					data: {
						username: 'operator',
						display: 'Shared Display Name',
						roles: [],
						type: 'oidc',
					},
				};
			},
		},
	};
	await user.restore(session as unknown as Parameters<typeof user.restore>[0]);
	expect(user.username).toBe('operator');
	expect(user.name).toBe('Shared Display Name');
});
