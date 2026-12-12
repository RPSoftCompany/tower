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
			<h2 class="tower-connection__title">Vault</h2>
			<p class="tower-connection__description">
				Configure the HashiCorp Vault server that Vault variables are read from.
			</p>
		</header>

		<div v-if="loading && !saved" class="tower-entity-list__state">
			<q-spinner size="1.25rem" />
			<span>Loading Vault settings…</span>
		</div>
		<empty-state
			v-else-if="loadError"
			error
			icon="sym_o_error"
			text="Check your connection and try again."
			title="Vault settings could not be loaded"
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
				description="Allow Tower to read Vault variables. While disabled, they have no value."
				title="Vault connection"
			/>

			<settings-section
				description="Configure the address of the Vault server."
				title="Connection details"
			>
				<q-input
					v-model="draft.url"
					class="tower-mono-input"
					hide-bottom-space
					label="URL"
					outlined
					placeholder="https://vault.example.com:8200"
				/>
				<connection-test
					:payload="draft"
					:relevant="[draft.url]"
					description="Sends a request to the URL and checks that the server answers. Tokens are not checked."
					success-text="The server at the URL answered."
					type="Vault"
				/>
			</settings-section>

			<settings-section
				description="Configure the tokens Tower reads Vault variables with."
				title="Tokens"
			>
				<div class="tower-action-row">
					<div class="tw:flex-1 tw:min-w-0">
						<div class="tower-action-row__title">
							Use one token for all requests
						</div>
						<div class="tower-action-row__description">
							Otherwise each base model value can have a token of its own.
						</div>
					</div>
					<q-toggle
						v-model="draft.useGlobalToken"
						aria-label="Use one token for all requests"
						color="accent"
					/>
				</div>

				<secret-input
					v-if="draft.useGlobalToken"
					v-model="draft.globalToken"
					label="Global token"
				/>
				<template v-else>
					<p class="tower-settings-note tw:mt-0">
						For a configuration, Tower tries the tokens of its base model values
						one after another and uses the first that returns the variable.
					</p>
					<ul
						v-if="draft.tokens.length > 0"
						aria-label="Tokens of base model values"
						class="tower-token-list"
					>
						<li
							v-for="token of draft.tokens"
							:key="`${token.base}/${token.name}`"
							class="tower-token-list__row"
						>
							<div class="tower-token-list__model">
								<span class="tower-token-list__base">{{ token.base }}</span>
								<span class="tower-token-list__name">{{ token.name }}</span>
							</div>
							<secret-input
								v-model="token.token"
								:data-token="`${token.base}/${token.name}`"
								:label="`Token of ${token.base} ${token.name}`"
								class="tw:flex-1 tw:min-w-0"
								dense
								hide-label
							/>
							<q-btn
								:aria-label="`Remove the token of ${token.base} ${token.name}`"
								class="tower-btn-secondary"
								flat
								icon="sym_o_delete"
								padding="xs"
								@click="removeToken(token)"
							/>
						</li>
					</ul>
					<div v-else class="tower-settings-note">No tokens configured.</div>
					<div class="tower-token-add">
						<q-select
							v-model="newBase"
							:options="baseNames"
							class="tower-token-add__field"
							dense
							label="Base"
							outlined
							@update:model-value="loadModels"
						/>
						<q-select
							v-model="newModel"
							:disable="!newBase"
							:options="modelNames"
							class="tower-token-add__field"
							dense
							label="Value"
							outlined
						/>
						<q-btn
							:disable="!newBase || !newModel"
							class="tower-btn-secondary"
							flat
							icon="sym_o_add"
							label="Add token"
							no-caps
							@click="addToken"
						/>
					</div>
				</template>
			</settings-section>

			<save-panel
				v-if="changeCount > 0 || saving"
				:change-count="changeCount"
				:loading="saving"
				:save-enabled="changeCount > 0"
				class="tower-connection__save"
				context="Vault settings"
				discardable
				@discard="discard"
				@save-clicked="save"
			/>
		</template>
	</div>
</template>

<script lang="ts" setup>
import { computed, nextTick, onMounted, Ref, ref, watch } from 'vue';
import { useQuasar } from 'quasar';
import { towerAxios } from 'boot/axios';
import { basesStore } from 'stores/bases';
import { ConfigurationModel } from 'components/configurationModel/configurationModel';
import SavePanel from 'components/basic/savePanel.vue';
import EmptyState from 'components/basic/emptyState.vue';
import SettingsSection from 'components/settings/settingsSection.vue';
import ConnectionActivation from 'components/connections/connectionActivation.vue';
import ConnectionTest from 'components/connections/connectionTest.vue';
import SecretInput from 'components/connections/secretInput.vue';
import { navigationStore } from 'stores/navigation';

//====================================================
// Interfaces
//====================================================
interface VaultToken {
	base: string;
	name: string;
	token: string;
}

interface Vault {
	enabled: boolean;
	system: string;
	tokens: Array<VaultToken>;
	useGlobalToken: boolean;
	globalToken?: string;
	url: string;
	_id: string;
}

//====================================================
// Const
//====================================================
const $q = useQuasar();
const basesSt = basesStore();
const navigationSt = navigationStore();

//====================================================
// Data
//====================================================
const saved: Ref<Vault | null> = ref(null);
const draft: Ref<Vault | null> = ref(null);
const loading = ref(false);
const loadError = ref(false);
const saving = ref(false);
const newBase: Ref<string | null> = ref(null);
const newModel: Ref<string | null> = ref(null);
const modelNames: Ref<Array<string>> = ref([]);

//====================================================
// onMounted
//====================================================
onMounted(async () => {
	await load();
});

//====================================================
// Computed
//====================================================
const baseNames = computed(() => basesSt.getBases.map((base) => base.name));

const copy = (value: Vault): Vault => ({
	...value,
	tokens: value.tokens.map((el) => ({ ...el })),
});

const same = (a: unknown, b: unknown) => (a ?? '') === (b ?? '');

const tokensText = (tokens: Array<VaultToken>) =>
	tokens
		.map((el) => JSON.stringify([el.base, el.name, el.token ?? '']))
		.sort()
		.join('\n');

const changeCount = computed(() => {
	const now = draft.value;
	const then = saved.value;
	if (!now || !then) {
		return 0;
	}
	return [
		now.enabled !== then.enabled,
		!same(now.url, then.url),
		now.useGlobalToken !== then.useGlobalToken,
		!same(now.globalToken, then.globalToken),
		tokensText(now.tokens) !== tokensText(then.tokens),
	].filter(Boolean).length;
});

//====================================================
// Methods
//====================================================
const load = async () => {
	loading.value = true;
	loadError.value = false;
	try {
		const filter = { where: { system: 'Vault' } };
		const response = await towerAxios.get(
			`/connections?filter=${JSON.stringify(filter)}`,
		);
		const data = response.data[0];
		saved.value = {
			enabled: !!data.enabled,
			system: 'Vault',
			url: data.url ?? '',
			useGlobalToken: !!data.useGlobalToken,
			globalToken: data.globalToken,
			tokens: [...(data.tokens ?? [])],
			_id: data._id,
		};
		draft.value = copy(saved.value);
	} catch (e) {
		loadError.value = true;
	}
	loading.value = false;
};

const loadModels = async () => {
	newModel.value = null;
	modelNames.value = [];
	if (!newBase.value) {
		return;
	}
	const filter = { where: { base: newBase.value }, order: 'name ASC' };
	try {
		const response = await towerAxios.get(
			`/configurationModels?filter=${JSON.stringify(filter)}`,
		);
		modelNames.value = (response.data as Array<ConfigurationModel>).map(
			(el) => el.name,
		);
	} catch (e) {
		$q.notify({
			color: 'negative',
			position: 'top',
			icon: 'sym_o_error',
			message: 'Error collecting base model values',
		});
	}
};

/**
 * Adds a token for a value, or goes to the one it has
 */
const addToken = async () => {
	const base = newBase.value;
	const name = newModel.value;
	if (!draft.value || !base || !name) {
		return;
	}
	if (!draft.value.tokens.some((el) => el.base === base && el.name === name)) {
		draft.value.tokens.push({ base, name, token: '' });
	}
	newModel.value = null;
	await nextTick();
	// Quasar puts data attributes on the input itself
	document
		.querySelector<HTMLInputElement>(`input[data-token="${base}/${name}"]`)
		?.focus();
};

const removeToken = (token: VaultToken) => {
	if (draft.value) {
		draft.value.tokens = draft.value.tokens.filter((el) => el !== token);
	}
};

const discard = () => {
	if (saved.value) {
		draft.value = copy(saved.value);
	}
};

const save = async () => {
	if (!draft.value || saving.value) {
		return;
	}
	const snapshot = copy(draft.value);
	saving.value = true;
	try {
		await towerAxios.patch('/connections', snapshot);
		saved.value = snapshot;
		$q.notify({
			color: 'positive',
			position: 'top',
			message: 'Vault settings saved successfully',
		});
	} catch (e) {
		$q.notify({
			color: 'negative',
			position: 'top',
			icon: 'sym_o_error',
			message: 'Error saving Vault settings',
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
