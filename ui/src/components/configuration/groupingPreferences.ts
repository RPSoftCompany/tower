import { pathValuesKey } from '../navigator/configurationPath';
import type { SavedPath, PathValues } from '../../stores/pathPreferences';

export type GroupingView = 'table' | 'tree';

/** A page that remembers its own view. */
export type GroupingPage = SavedPath['kind'] | 'archive' | 'timeArchive';

export interface GroupingTarget {
	readonly kind: SavedPath['kind'];
	readonly path: readonly Readonly<PathValues[number]>[];
}

export interface GroupingPreferenceScope {
	/** Stable deployment identifier. Tower currently serves from the origin root. */
	readonly deployment: string;
	/** Authenticated username from the session or login response. */
	readonly username: string;
}

export interface GroupingPreferences {
	readCustomSeparator(target: GroupingTarget): Promise<string | undefined>;
	saveCustomSeparator(target: GroupingTarget, separator: string): Promise<void>;
	resetCustomSeparator(target: GroupingTarget): Promise<void>;
	/** Of one page: each keeps its own. */
	readPreferredView(kind?: GroupingPage): Promise<GroupingView>;
	savePreferredView(view: GroupingView, kind?: GroupingPage): Promise<void>;
}

interface BrowserServices {
	getStorage(): Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | undefined;
	getSubtleCrypto(): Pick<SubtleCrypto, 'digest'> | undefined;
}

const keyPrefix = 'tower.grouping.v1.';

function readValue(raw: string | null | undefined): unknown {
	if (raw == null) {
		return undefined;
	}
	try {
		return JSON.parse(raw);
	} catch {
		return undefined;
	}
}

/**
 * Create after authentication and discard on sign-out or account/deployment
 * change. Supply only authorized canonical paths. Use the same configuration
 * kind and ordered path for live and historical versions. Call save only for
 * an explicit user choice. An absent separator means automatic detection.
 *
 * Each key is the version prefix and SHA-256 of a UTF-8 JSON identity tuple.
 * Its configuration component is the existing ordered base/value encoding,
 * including empty values and only the bases that apply. The digest obscures
 * the raw path in keys and provides no confidentiality or authorization.
 *
 * Reads never write. Failed writes and resets override storage in memory for
 * this adapter, including when hashing or storage is unavailable. A failed
 * reset uses a tombstone so a stale stored choice cannot immediately resurface.
 */
export function createGroupingPreferences(
	{ deployment, username }: GroupingPreferenceScope,
	{
		getStorage = () => globalThis.localStorage,
		getSubtleCrypto = () => globalThis.crypto?.subtle,
	}: Partial<BrowserServices> = {},
): GroupingPreferences {
	if (!deployment || !username) {
		throw new TypeError(
			'Grouping preferences require a deployment and username',
		);
	}

	const fallback = new Map<string, string | null>();
	const pendingKeys = new Map<string, Promise<string | undefined>>();
	// The view of Configuration came first, and its entry names no kind
	const viewIdentity = (kind: GroupingPage) =>
		JSON.stringify([
			deployment,
			username,
			'view',
			...(kind === 'configuration' ? [] : [kind]),
		]);
	const separatorIdentity = ({ kind, path }: GroupingTarget) =>
		JSON.stringify([
			deployment,
			username,
			'separator',
			kind,
			pathValuesKey(path),
		]);

	async function deriveKey(identity: string): Promise<string | undefined> {
		try {
			const crypto = getSubtleCrypto();
			if (!crypto) {
				return undefined;
			}
			const digest = await crypto.digest(
				'SHA-256',
				new TextEncoder().encode(identity),
			);
			return (
				keyPrefix +
				Array.from(new Uint8Array(digest), (byte) =>
					byte.toString(16).padStart(2, '0'),
				).join('')
			);
		} catch {
			return undefined;
		}
	}

	function keyFor(identity: string) {
		// Concurrent operations on the same entry await the same digest, so
		// their synchronous storage operations run in call order.
		let key = pendingKeys.get(identity);
		if (!key) {
			key = deriveKey(identity).finally(() => pendingKeys.delete(identity));
			pendingKeys.set(identity, key);
		}
		return key;
	}

	async function read(identity: string): Promise<unknown> {
		const key = await keyFor(identity);
		if (fallback.has(identity)) {
			return readValue(fallback.get(identity));
		}
		try {
			return key === undefined
				? undefined
				: readValue(getStorage()?.getItem(key));
		} catch {
			return undefined;
		}
	}

	async function update(identity: string, value: string | null): Promise<void> {
		const key = await keyFor(identity);
		try {
			const storage = key === undefined ? undefined : getStorage();
			if (storage && key !== undefined) {
				if (value === null) {
					storage.removeItem(key);
				} else {
					storage.setItem(key, value);
				}
				fallback.delete(identity);
				return;
			}
		} catch {
			// Keep the explicit selection effective when the browser refuses it.
		}
		fallback.set(identity, value);
	}

	return {
		async readCustomSeparator(target) {
			const value = await read(separatorIdentity(target));
			return typeof value === 'string' && value !== '' ? value : undefined;
		},
		async saveCustomSeparator(target, separator) {
			if (typeof separator !== 'string' || separator === '') {
				throw new RangeError('Variable name separator must not be empty');
			}
			await update(separatorIdentity(target), JSON.stringify(separator));
		},
		resetCustomSeparator: (target) => update(separatorIdentity(target), null),
		async readPreferredView(kind = 'configuration') {
			return (await read(viewIdentity(kind))) === 'tree' ? 'tree' : 'table';
		},
		async savePreferredView(view, kind = 'configuration') {
			if (view !== 'table' && view !== 'tree') {
				throw new TypeError('Unknown grouping view');
			}
			await update(viewIdentity(kind), JSON.stringify(view));
		},
	};
}
