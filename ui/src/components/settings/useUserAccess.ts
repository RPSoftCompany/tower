import { ref } from 'vue';
import { towerAxios } from 'boot/axios';
import type { Policy, ProviderType } from './providers';

export interface ExternalMembership {
	mappingId: string;
	externalId: string;
	displayName?: string;
	groupId: string;
	groupName: string | null;
	status: 'current' | 'mappingRemoved' | 'mappingChanged' | 'groupDeleted';
}
export interface SessionAccess {
	signedInAt: string;
	expiresAt: string;
	groups: string[];
	// Those of groups granted by an external mapping
	external: string[];
	permissions: string[];
}
export interface UserAccess {
	// The account waits for an administrator to associate it with a provider
	review: boolean;
	provider: {
		id: string;
		name: string;
		type: ProviderType;
		enabled: boolean;
		source: string | null;
		policy: Policy | null;
	} | null;
	// The last successful lookup; null: there has never been one
	latest: { at: string; memberships: ExternalMembership[] } | null;
	sessions: SessionAccess[];
}

/**
 * Where the permissions of a single sign-on account come from, as Tower
 * evaluates them. An answer about another user than the last one asked for is
 * dropped.
 */
export function useUserAccess() {
	const access = ref<UserAccess | null>(null);
	const loading = ref(false);
	const error = ref(false);
	let latest = 0;

	const clear = () => {
		latest++;
		access.value = null;
		loading.value = false;
		error.value = false;
	};
	const load = async (id: string) => {
		clear();
		const request = latest;
		loading.value = true;
		try {
			const { data } = await towerAxios.get(`/members/${id}/access`);
			if (request === latest) access.value = data;
		} catch {
			if (request === latest) error.value = true;
		} finally {
			if (request === latest) loading.value = false;
		}
	};

	return { access, loading, error, load, clear };
}
