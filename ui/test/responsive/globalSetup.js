import {
	ADMIN_PASSWORD,
	api,
	getAdminToken,
	withDatabase,
} from '../e2e/helpers.js';
import { seed } from './seed.js';
import { markRun, removeLeftovers } from './cleanup.js';

// Dates are shown in many places: fixed, so that references can be compared
const DATE = new Date('2026-01-15T10:30:00Z');

export default async () => {
	await removeLeftovers();
	const stopMarking = await markRun();
	// The new user has to change the password
	await api(
		'POST',
		'/members/changeUserPassword',
		{ newPassword: ADMIN_PASSWORD },
		await getAdminToken(),
	);
	await seed(await getAdminToken());

	await withDatabase(async (db) => {
		for (const name of ['configuration', 'maxConfiguration']) {
			await db
				.collection(name)
				.updateMany({}, { $set: { effectiveDate: DATE } });
		}
		for (const name of ['constantVariable', 'maxConstantVariable']) {
			await db
				.collection(name)
				.updateMany(
					{ effectiveDate: { $exists: true } },
					{ $set: { effectiveDate: DATE } },
				);
		}
		await db
			.collection('execution')
			.updateMany(
				{},
				{ $set: { createdAt: DATE, startedAt: DATE, endedAt: DATE } },
			);
	});
	// Playwright calls it at the end of the run, before globalTeardown
	return stopMarking;
};
