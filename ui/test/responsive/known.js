import { test } from '@playwright/test';
import {
	existsSync,
	mkdirSync,
	readFileSync,
	rmdirSync,
	writeFileSync,
} from 'node:fs';
import { fileURLToPath } from 'node:url';

/*
 * The defects Tower has today. A new one fails, and so does one that is gone
 * but still listed here, so the list only describes what is left. With
 * KNOWN_DEFECTS=update the list is written from what a run finds: review the
 * change, as a regression would be accepted too.
 */
const file = fileURLToPath(new URL('./known-defects.json', import.meta.url));
const updating = process.env.KNOWN_DEFECTS === 'update';

const read = () =>
	existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {};

const sorted = (value) =>
	Array.isArray(value)
		? [...value].sort()
		: Object.fromEntries(
				Object.entries(value)
					.sort(([a], [b]) => a.localeCompare(b))
					.map(([key, el]) => [key, sorted(el)]),
			);

// One writer at a time: runs in parts (--shard) update it together
const locked = (run) => {
	const lock = `${file}.lock`;
	for (let attempt = 0; ; attempt++) {
		try {
			mkdirSync(lock);
			break;
		} catch (error) {
			if (error.code !== 'EEXIST' || attempt > 2000) throw error;
			Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 5);
		}
	}
	try {
		run();
	} finally {
		rmdirSync(lock);
	}
};

const write = (change) =>
	locked(() => {
		const known = read();
		change(known);
		writeFileSync(file, `${JSON.stringify(sorted(known), null, '\t')}\n`);
	});

/** Compares the kinds of defects of a page at a size with the known ones. */
export const knownLayout = (project, name, size, defects) => {
	const kinds = [...new Set(defects.map((el) => el.kind))].sort();
	if (updating) {
		write((known) => {
			const at = (((known.layout ??= {})[project] ??= {})[name] ??= {});
			if (kinds.length) at[size] = kinds;
			else delete at[size];
			if (!Object.keys(at).length) delete known.layout[project][name];
		});
		return [];
	}
	const known = read().layout?.[project]?.[name]?.[size] ?? [];
	return [
		...defects
			.filter((el) => !known.includes(el.kind))
			.map((el) => `new at ${size}, ${el.kind}: ${el.what}`),
		...known
			.filter((kind) => !kinds.includes(kind))
			.map((kind) => `fixed at ${size}, ${kind}: remove it from the list`),
	];
};

/**
 * Checks what a page must do. Returns whether it does, as what follows may
 * depend on it. Prepare the page before: a failure here counts as the defect.
 */
export const must = async (id, check) => {
	const { project } = test.info();
	let failure;
	try {
		await test.step(id, check);
	} catch (error) {
		failure = error;
	}
	if (updating) {
		write((known) => {
			const all = (known.behaviour ??= {});
			const projects = new Set(all[id] ?? []);
			projects[failure ? 'add' : 'delete'](project.name);
			if (projects.size) all[id] = [...projects];
			else delete all[id];
		});
		return !failure;
	}
	const known = read().behaviour?.[id]?.includes(project.name);
	if (failure && !known) throw failure;
	if (!failure && known) {
		throw new Error(`"${id}" works now: remove it from known-defects.json`);
	}
	if (failure) {
		test.info().annotations.push({ type: 'known defect', description: id });
	}
	return !failure;
};
