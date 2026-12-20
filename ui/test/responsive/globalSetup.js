import {
	ADMIN_PASSWORD,
	api,
	getAdminToken,
	withDatabase,
} from '../e2e/helpers.js';
import { seed } from './seed.js';
import { createRequire } from 'node:module';

const require = createRequire(new URL('../../../backend/', import.meta.url));

// Dates are shown in many places: fixed, so that references can be compared
const DATE = new Date('2026-01-15T10:30:00Z');

/*
 * Databases of runs that were stopped before their end, such as with Ctrl+C
 * twice: only names the tests make, and older than any run.
 */
export const removeLeftovers = async () => {
	const { MongoClient } = require('mongodb');
	const client = await new MongoClient(process.env.MONGO_URL).connect();
	try {
		const { databases } = await client.db().admin().listDatabases();
		const old = Date.now() - 12 * 3600 * 1000;
		for (const { name } of databases) {
			const made = Number(/^tower_ui_test_(\d{13})$/.exec(name)?.[1]);
			if (made && made < old) await client.db(name).dropDatabase();
		}
	} finally {
		await client.close();
	}
};

export default async () => {
	await removeLeftovers();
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
};
