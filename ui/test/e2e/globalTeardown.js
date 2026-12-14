import { createRequire } from 'node:module';

const require = createRequire(new URL('../../../backend/', import.meta.url));

export default async () => {
	const { MongoClient } = require('mongodb');
	const name = process.env.TOWER_TEST_DATABASE;

	if (!name?.startsWith('tower_ui_test_')) {
		return;
	}

	const client = await new MongoClient(process.env.MONGO_URL).connect();
	await client.db(name).dropDatabase();
	await client.close();
};
