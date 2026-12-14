import { ADMIN_PASSWORD, api, getAdminToken } from '../e2e/helpers.js';
import { seed } from './fixture.js';

export default async () => {
	// The new user has to change the password
	await api(
		'POST',
		'/members/changeUserPassword',
		{ newPassword: ADMIN_PASSWORD },
		await getAdminToken(),
	);
	await seed(await getAdminToken());
};
