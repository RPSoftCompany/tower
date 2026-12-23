// Evidence comes only from complete runs of Unicode punctuation and symbols.
const separatorRuns = /[\p{P}\p{S}]+/gu;

interface Prefix {
	children?: Map<string, Prefix>;
	firstName?: number;
	shared?: true;
}

interface Evidence {
	names: Set<number>;
	sharedPrefixes: number;
}

function extend(prefix: Prefix, part: string): Prefix {
	const children = (prefix.children ??= new Map());
	let child = children.get(part);
	if (!child) {
		child = {};
		children.set(part, child);
	}
	return child;
}

/**
 * Detects a literal separator from the complete, unfiltered, authorized set
 * of names for an open configuration (or the authorized union for comparison).
 * The caller owns when to detect and how long to keep the result.
 *
 * A candidate needs at least one exact prefix followed by that whole internal
 * run in two distinct names. Those names necessarily have different suffixes.
 * Rank by the number of names taking part in shared splits, then by the number
 * of shared prefixes. A tie between distinct complete runs yields undefined.
 *
 * Expected linear time and space in input text length and name count, using
 * maps to intern prefix chunks, with no rescans per candidate or full-prefix
 * copies. The candidate runs themselves are passed through as literal text.
 */
export function detectVariableSeparator(
	names: Iterable<string>,
): string | undefined {
	const distinct = new Set(names);
	if (distinct.size < 2) {
		return undefined;
	}

	const root: Prefix = {};
	const candidates = new Map<string, Evidence>();
	let nameId = 0;
	for (const name of distinct) {
		nameId++;
		let prefix = root;
		let offset = 0;
		for (const match of name.matchAll(separatorRuns)) {
			const run = match[0];
			const start = match.index;
			const end = start + run.length;
			if (end === name.length) {
				break;
			}

			if (start > offset) {
				prefix = extend(prefix, name.slice(offset, start));
			}
			prefix = extend(prefix, run);
			offset = end;
			if (start === 0) {
				// Keep the leading run in the exact prefix but give it no vote.
				continue;
			}

			if (prefix.firstName === undefined) {
				prefix.firstName = nameId;
				continue;
			}

			let evidence = candidates.get(run);
			if (!evidence) {
				evidence = { names: new Set(), sharedPrefixes: 0 };
				candidates.set(run, evidence);
			}
			if (!prefix.shared) {
				prefix.shared = true;
				evidence.sharedPrefixes++;
				evidence.names.add(prefix.firstName);
			}
			evidence.names.add(nameId);
		}
	}

	let best: string | undefined;
	let bestScore: Evidence | undefined;
	let tied = false;
	for (const [run, evidence] of candidates) {
		const difference = bestScore
			? evidence.names.size - bestScore.names.size ||
				evidence.sharedPrefixes - bestScore.sharedPrefixes
			: 1;
		if (difference > 0) {
			best = run;
			bestScore = evidence;
			tied = false;
		} else if (difference === 0) {
			tied = true;
		}
	}
	return tied ? undefined : best;
}
