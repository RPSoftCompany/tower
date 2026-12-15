<!--
  - Copyright RPSoft 2019,2023. All Rights Reserved.
  - This file is part of RPSoft Tower.
  -
  - Tower is free software: you can redistribute it and/or modify
  - it under the terms of the GNU General Public License as published by
  - the Free Software Foundation; either version 3 of the License, or
  - (at your option) any later version.
  -
  - Tower is distributed in the hope that it will be useful,
  - but WITHOUT ANY WARRANTY; without even the implied warranty of
  - MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
  - GNU General Public License for more details.
  -
  - You should have received a copy of the GNU General Public License
  - along with Tower. If not, see http:www.gnu.org/licenses/gpl-3.0.html.
  -->

<template>
	<div class="tower-connection">
		<header class="tower-connection__header">
			<h2 class="tower-connection__title">LDAP</h2>
			<p class="tower-connection__description">
				Configure Tower's connection to an LDAP directory.
			</p>
		</header>

		<div v-if="loading && !saved" class="tower-entity-list__state">
			<q-spinner size="1.25rem" />
			<span>Loading LDAP settings…</span>
		</div>
		<empty-state
			v-else-if="loadError"
			error
			icon="sym_o_error"
			text="Check your connection and try again."
			title="LDAP settings could not be loaded"
		>
			<q-btn
				class="tower-btn-secondary"
				flat
				icon="sym_o_refresh"
				label="Try again"
				@click="load"
			/>
		</empty-state>

		<template v-else-if="draft && saved">
			<connection-activation
				v-model="draft.enabled"
				:saved="saved.enabled"
				description="Allow users to sign in to Tower with their LDAP accounts."
				title="LDAP connection"
			/>

			<settings-section
				description="Configure the directory address and authentication credentials."
				title="Connection details"
			>
				<div class="tower-connection-fields">
					<field-help>
						<template #default="{ describedBy }">
							<q-input
								:aria-describedby="describedBy"
								v-model="draft.url"
								class="tower-mono-input"
								hide-bottom-space
								label="URL"
								outlined
							/>
						</template>
						<template #help
							>The address of the directory. Example:
							<code>ldap://ldap.example.com:389</code></template
						>
					</field-help>
					<field-help>
						<template #default="{ describedBy }">
							<q-input
								:aria-describedby="describedBy"
								v-model="draft.searchBase"
								class="tower-mono-input"
								hide-bottom-space
								label="Base DN"
								outlined
							/>
						</template>
						<template #help
							>Where users are searched for. Example:
							<code>dc=example,dc=com</code></template
						>
					</field-help>
					<field-help>
						<template #default="{ describedBy }">
							<q-input
								:aria-describedby="describedBy"
								v-model="draft.bindDN"
								class="tower-mono-input"
								hide-bottom-space
								label="User DN"
								outlined
							/>
						</template>
						<template #help
							>The account Tower signs in with to search for users. Example:
							<code>cn=admin,dc=example,dc=com</code></template
						>
					</field-help>
					<credential-field
						v-model="draft.bindCredentials"
						:configured="!!saved?.bindCredentialsConfigured"
						:unreadable="saved?.bindCredentialsState === 'unreadable'"
						hidden-text="The password is hidden."
						label="User DN password"
						noun="password"
						removable
					/>
				</div>
				<connection-test
					:payload="testPayload"
					:relevant="[draft.url, draft.bindDN, draft.bindCredentials]"
					description="Signs in to the directory at the URL with the User DN and its password. Users and the mapping are not checked."
					success-text="The directory accepted the User DN and password."
					type="LDAP"
				/>
			</settings-section>

			<settings-section
				description="Define how LDAP users are represented in Tower."
				title="User mapping"
			>
				<div class="tower-connection-fields">
					<div class="tower-connection-fields__pair">
						<field-help>
							<template #default="{ describedBy }">
								<q-input
									:aria-describedby="describedBy"
									v-model="draft.usernameAttribute"
									class="tower-mono-input"
									hide-bottom-space
									label="Username attribute"
									outlined
								/>
							</template>
							<template #help
								>Matched with the name entered to sign in. Example:
								<code>uid</code></template
							>
						</field-help>
						<field-help>
							<template #default="{ describedBy }">
								<q-input
									:aria-describedby="describedBy"
									v-model="draft.displayAttribute"
									class="tower-mono-input"
									hide-bottom-space
									label="Display attribute"
									outlined
								/>
							</template>
							<template #help
								>Shown as the user's name in Tower. Example:
								<code>cn</code></template
							>
						</field-help>
					</div>
					<field-help>
						<template #default="{ describedBy }">
							<q-select
								:aria-describedby="describedBy"
								v-model="draft.defaultGroups"
								:options="allGroups"
								hide-bottom-space
								label="Default LDAP user groups (optional)"
								multiple
								outlined
								use-chips
							/>
						</template>
						<template #help
							>Given to an LDAP user when their Tower account is created, at
							their first sign-in.</template
						>
					</field-help>
				</div>
			</settings-section>

			<save-panel
				v-if="changeCount > 0 || saving"
				:change-count="changeCount"
				:loading="saving"
				:save-enabled="changeCount > 0"
				class="tower-connection__save"
				context="LDAP settings"
				discardable
				@discard="discard"
				@save-clicked="save"
			/>
		</template>
	</div>
</template>

<script lang="ts" setup>
import FieldHelp from 'components/basic/fieldHelp.vue';
import { computed, onMounted, Ref, ref, watch } from 'vue';
import { useQuasar } from 'quasar';
import { towerAxios } from 'boot/axios';
import { Group } from 'pages/settings/types/group';
import SavePanel from 'components/basic/savePanel.vue';
import EmptyState from 'components/basic/emptyState.vue';
import SettingsSection from 'components/settings/settingsSection.vue';
import ConnectionActivation from 'components/connections/connectionActivation.vue';
import ConnectionTest from 'components/connections/connectionTest.vue';
import CredentialField from 'components/connections/credentialField.vue';
import {
	SecretChange,
	secretChanged,
	withSecrets,
} from 'components/connections/credentials';
import { navigationStore } from 'stores/navigation';

//====================================================
// Interfaces
//====================================================
interface LDAP {
	enabled: boolean;
	system: string;
	// The change of the password: the saved one is never sent to the browser
	bindCredentials?: SecretChange;
	bindCredentialsConfigured?: boolean | undefined;
	// Saved, but it cannot be decrypted
	bindCredentialsState?: string | undefined;
	bindDN: string | null;
	displayAttribute: string | null;
	searchBase: string | null;
	url: string | null;
	usernameAttribute: string | null;
	defaultGroups: Array<string>;
	_id: string;
}

const TEXT_FIELDS = [
	'url',
	'searchBase',
	'bindDN',
	'usernameAttribute',
	'displayAttribute',
] as const;

//====================================================
// Const
//====================================================
const $q = useQuasar();
const navigationSt = navigationStore();

//====================================================
// Data
//====================================================
const saved: Ref<LDAP | null> = ref(null);
const draft: Ref<LDAP | null> = ref(null);
const allGroups: Ref<Array<string>> = ref([]);
const loading = ref(false);
const loadError = ref(false);
const saving = ref(false);

//====================================================
// onMounted
//====================================================
onMounted(async () => {
	await load();
});

//====================================================
// Computed
//====================================================
const copy = (value: LDAP): LDAP => ({
	...value,
	defaultGroups: [...value.defaultGroups],
});

// Without a new password, the backend tests with the saved one
const testPayload = computed(() =>
	withSecrets(draft.value ?? {}, ['bindCredentials']),
);

// An empty field and a missing value are the same
const same = (a: unknown, b: unknown) => (a ?? '') === (b ?? '');

const changeCount = computed(() => {
	const now = draft.value;
	const then = saved.value;
	if (!now || !then) {
		return 0;
	}
	let count = TEXT_FIELDS.filter(
		(field) => !same(now[field], then[field]),
	).length;
	if (now.enabled !== then.enabled) {
		count++;
	}
	if (secretChanged(now.bindCredentials)) {
		count++;
	}
	const groups = [...now.defaultGroups].sort().join('\n');
	if (groups !== [...then.defaultGroups].sort().join('\n')) {
		count++;
	}
	return count;
});

//====================================================
// Methods
//====================================================
const load = async () => {
	loading.value = true;
	loadError.value = false;
	try {
		const filter = { where: { system: 'LDAP' } };
		const [connections, groups] = await Promise.all([
			towerAxios.get(`/connections?filter=${JSON.stringify(filter)}`),
			towerAxios.get('/groups'),
		]);
		const data = connections.data[0] ?? {};
		saved.value = {
			enabled: !!data.enabled,
			system: 'LDAP',
			bindCredentialsConfigured: !!data.bindCredentialsConfigured,
			bindCredentialsState: data.bindCredentialsState,
			bindDN: data.bindDN ?? null,
			displayAttribute: data.displayAttribute ?? null,
			searchBase: data.searchBase ?? null,
			url: data.url ?? null,
			usernameAttribute: data.usernameAttribute ?? null,
			defaultGroups: [...(data.defaultGroups ?? [])],
			_id: data._id ?? null,
		};
		draft.value = copy(saved.value);
		allGroups.value = (groups.data as Array<Group>).map((el) => el.name);
	} catch (e) {
		loadError.value = true;
	}
	loading.value = false;
};

const discard = () => {
	if (saved.value) {
		draft.value = copy(saved.value);
	}
};

/**
 * Saves what the form holds now; edits made meanwhile stay pending
 */
const save = async () => {
	if (!draft.value || saving.value) {
		return;
	}
	const snapshot = copy(draft.value);
	saving.value = true;
	try {
		const response = await towerAxios.patch(
			'/connections',
			withSecrets(snapshot, ['bindCredentials']),
		);
		saved.value = {
			...snapshot,
			bindCredentials: undefined,
			bindCredentialsConfigured: !!response.data?.bindCredentialsConfigured,
			bindCredentialsState: response.data?.bindCredentialsState,
		};
		// The password saved is not kept in the page
		if (draft.value?.bindCredentials === snapshot.bindCredentials) {
			draft.value.bindCredentials = undefined;
		}
		draft.value = draft.value
			? {
					...draft.value,
					bindCredentialsConfigured: saved.value.bindCredentialsConfigured,
				}
			: null;
		$q.notify({
			color: 'positive',
			position: 'top',
			message: 'LDAP settings saved successfully',
		});
	} catch (e) {
		$q.notify({
			color: 'negative',
			position: 'top',
			icon: 'sym_o_error',
			message: 'Error saving LDAP settings',
		});
	}
	saving.value = false;
};

//====================================================
// Watch
//====================================================
watch(
	() => changeCount.value > 0,
	(changed) => {
		if (changed) {
			navigationSt.preventNavigation();
		} else {
			navigationSt.allowNavigation();
		}
	},
);
</script>
