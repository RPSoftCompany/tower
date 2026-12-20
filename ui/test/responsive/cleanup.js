import { hostname } from 'node:os';
import { createRequire } from 'node:module';

const require = createRequire(new URL('../../../backend/', import.meta.url));

/*
 * Test databases left by runs stopped before their end (Ctrl+C twice, a
 * killed machine). One is dropped only when all of these hold:
 *
 * - the server is a disposable one: on this machine (loopback), or named
 *   disposable with TOWER_TEST_CLEANUP=1;
 * - its name is one the tests make, tower_ui_test_<13 digits>;
 * - it holds the mark of a run of these tests, written when the run began;
 * - that run is over: its heartbeat stopped more than an hour ago, and, when
 *   it ran on this machine, its process is gone.
 *
 * Other databases, and runs still going, are never touched.
 */
const MARK = 'towerTestRun';
const BY = 'tower-responsive-tests';
const HEARTBEAT = 60 * 1000;
const STALE = 60 * 60 * 1000;
const NAME = /^tower_ui_test_\d{13}$/;

export const disposable = (url) => {
	if (process.env.TOWER_TEST_CLEANUP === '1') {
		return true;
	}
	try {
		const host = new URL(url).hostname.replace(/^\[|\]$/g, '');
		return ['127.0.0.1', 'localhost', '::1'].includes(host);
	} catch {
		return false;
	}
};

const alive = (pid) => {
	try {
		process.kill(pid, 0);
		return true;
	} catch (error) {
		// Exists, but belongs to someone else
		return error.code === 'EPERM';
	}
};

/** Whether the database is one of an ended run, by its mark. */
export const ended = (mark, now = Date.now()) =>
	!!mark &&
	mark.by === BY &&
	mark.heartbeatAt instanceof Date &&
	now - mark.heartbeatAt.getTime() > STALE &&
	!(mark.host === hostname() && alive(mark.pid));

/** Drops the databases of ended runs; returns their names. */
export const removeLeftovers = async (url = process.env.MONGO_URL) => {
	if (!disposable(url)) {
		return [];
	}
	const { MongoClient } = require('mongodb');
	const client = await new MongoClient(url).connect();
	const removed = [];
	try {
		const { databases } = await client.db().admin().listDatabases();
		for (const { name } of databases) {
			if (!NAME.test(name) || name === process.env.TOWER_TEST_DATABASE) {
				continue;
			}
			const mark = await client
				.db(name)
				.collection(MARK)
				.findOne({ _id: 'run' });
			if (ended(mark)) {
				await client.db(name).dropDatabase();
				removed.push(name);
			}
		}
	} finally {
		await client.close();
	}
	return removed;
};

/**
 * Marks the database of this run, and keeps it marked as running until the
 * returned function stops it
 */
export const markRun = async (
	url = process.env.MONGO_URL,
	name = process.env.TOWER_TEST_DATABASE,
) => {
	const { MongoClient } = require('mongodb');
	const client = await new MongoClient(url).connect();
	const runs = client.db(name).collection(MARK);
	const now = new Date();
	await runs.updateOne(
		{ _id: 'run' },
		{
			$set: { by: BY, host: hostname(), pid: process.pid, heartbeatAt: now },
			$setOnInsert: { startedAt: now },
		},
		{ upsert: true },
	);
	const timer = setInterval(() => {
		runs
			.updateOne({ _id: 'run' }, { $set: { heartbeatAt: new Date() } })
			.catch(() => undefined);
	}, HEARTBEAT);
	timer.unref();
	return async () => {
		clearInterval(timer);
		await client.close();
	};
};
