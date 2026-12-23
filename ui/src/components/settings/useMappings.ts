import { ref } from 'vue';
import { towerAxios } from 'boot/axios';
import { providerApi, type Policy } from './providers';

export interface MappingProvider {
	id: string;
	name: string;
	type: 'oidc' | 'entra';
	enabled: boolean;
	revision: number;
	policy: Policy | null;
}
export interface Mapping {
	id: string;
	providerId: string;
	externalId: string;
	displayName?: string;
	groupId: string;
	// null: the Tower group was deleted, so the mapping grants nothing
	groupName: string | null;
}

/**
 * The external group mappings of every provider, as saved in Tower
 */
export function useMappings() {
	const providers = ref<MappingProvider[]>([]);
	const mappings = ref<Mapping[]>([]);
	const loading = ref(false);
	const error = ref(false);
	let latest = 0;

	const load = async () => {
		const request = ++latest;
		loading.value = true;
		try {
			const { data } = await towerAxios.get(`${providerApi}/mappings`);
			if (request !== latest) return;
			providers.value = data.providers;
			mappings.value = data.mappings;
			error.value = false;
		} catch {
			if (request === latest) error.value = true;
		} finally {
			if (request === latest) loading.value = false;
		}
	};

	return { providers, mappings, loading, error, load };
}
export type Mappings = ReturnType<typeof useMappings>;
